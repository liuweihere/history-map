import { mkdir, mkdtemp, open, readFile, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

// 发布阶段使用的 fs 操作集合。默认指向 node:fs/promises；测试可通过
// runExport({ fsOps }) 注入受控失败，精确复现发布阶段某一文件操作出错时的
// 数据保全行为。注入仅作用于发布阶段（备份/搬运/回滚/锁），编译/读取阶段
// 始终使用真实 fs，避免测试意外改变编译语义。
export type PublishFs = {
  mkdir: typeof mkdir;
  mkdtemp: typeof mkdtemp;
  readdir: typeof readdir;
  rename: typeof rename;
  unlink: typeof unlink;
  rm: typeof rm;
  writeFile: typeof writeFile;
  readFile: typeof readFile;
  open: typeof open;
};

export const DEFAULT_PUBLISH_FS: PublishFs = {
  mkdir,
  mkdtemp,
  readdir,
  rename,
  unlink,
  rm,
  writeFile,
  readFile,
  open,
};

// 判定输出目录中属于「生成物」的文件名：发布阶段只移动/清理这些文件，
// 所有未知非生成文件（README、手写 JSON 等）一律原位保留，不被搬运、
// 不被覆盖、不被删除。
// 注意：与 site/scripts/sync-history-data.mjs 的 isHistoryExport 必须保持一致
// （由 site/test/cross-package-contract.test.mjs 守护）。
export type CompileScope = "all" | "stories" | "footprints";

export function isStoryExportName(fileName: string): boolean {
  return (
    fileName === "pre403-milestones.geojson" ||
    ((fileName.startsWith("event_") ||
      fileName.startsWith("story-") ||
      fileName === "timeline-rail.json") &&
      fileName.endsWith(".json"))
  );
}

export function isFootprintExportName(fileName: string): boolean {
  return (
    (fileName.startsWith("poem_") || fileName.startsWith("person_")) &&
    fileName.endsWith(".json")
  );
}

export function isExportNameInScope(fileName: string, scope: CompileScope): boolean {
  if (scope === "stories") return isStoryExportName(fileName);
  if (scope === "footprints") return isFootprintExportName(fileName);
  return isGeneratedExportName(fileName);
}

export function isGeneratedExportName(fileName: string): boolean {
  return isStoryExportName(fileName) || isFootprintExportName(fileName);
}

// 发布阶段发布失败且回滚未能完整恢复旧产物时抛出。backupDir 被保留不删除，
// 操作者可据此人工恢复。runExport 据此类型保留并发锁（fail-closed）。
export class ExportRollbackIncompleteError extends Error {
  readonly backupDir: string;
  readonly cause: unknown;
  constructor(backupDir: string, cause: unknown) {
    super(
      `导出发布失败且回滚未能完整恢复旧产物。可恢复备份保留于：${backupDir}\n` +
        `请检查输出目录是否完整，不完整则从上述备份恢复旧生成物，` +
        `确认无误后删除同级 .export-lock 与残留暂存/备份目录再重跑。\n` +
        `原始失败原因：${cause instanceof Error ? cause.message : String(cause)}`,
    );
    this.name = "ExportRollbackIncompleteError";
    this.backupDir = backupDir;
    this.cause = cause;
  }
}

// EEXIST→ENOENT 重试上限：该窗口极小（EEXIST 后到 readFile 之间的微秒级间隙），
// 正常情况下 0~1 次即可收敛。3 次上限覆盖极端抖动，超出则 fail-closed。
const MAX_EEXIST_ENOENT_RETRIES = 3;

// acquireExportLock：原子排他创建（open 'wx' = O_CREAT|O_EXCL）守卫同目标并发导出。
// 创建成功即获得所有权；锁已存在 → fail-closed（抛错），绝不删除/覆盖他人锁。
// 写入 ownerTag（pid + 时间 + stagingDir）便于 releaseExportLock 核验归属。
export async function acquireExportLock(
  fs: PublishFs,
  lockPath: string,
  ownerTag: string,
  _eexistRetry = 0,
): Promise<void> {
  let handle;
  try {
    // 原子排他创建：文件不存在则创建并独占；已存在则抛 EEXIST（不覆盖他人锁）。
    handle = await fs.open(lockPath, "wx");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      // 锁已存在 → fail-closed。读取现有 ownerTag 用于诊断，绝不删除/覆盖。
      // 极小窗口：EEXIST 后读取时锁已被他人释放（ENOENT）→ 有界重试原子创建。
      let existing: string | null = null;
      try {
        existing = await fs.readFile(lockPath, "utf8");
      } catch (readError) {
        if ((readError as NodeJS.ErrnoException).code !== "ENOENT") throw readError;
        if (_eexistRetry >= MAX_EEXIST_ENOENT_RETRIES) {
          throw new Error(
            `导出锁创建反复 EEXIST→ENOENT（已重试 ${_eexistRetry} 次），` +
            `疑似竞争抖动：${lockPath}\n` +
            `请稍后重试；若持续失败请手动核查锁文件状态。`,
          );
        }
        return acquireExportLock(fs, lockPath, ownerTag, _eexistRetry + 1);
      }
      throw new Error(
        `导出锁已存在，同目标并发导出被拒绝（fail-closed）：${lockPath}\n` +
        `锁内容：\n${existing}\n` +
        `若为残留锁（进程意外退出），请先核查输出目录与同级 export-backup-* ` +
        `备份完整性，确认无误后手动删除该锁再重跑。本实现不会自动清除他人/残留锁。`,
      );
    }
    throw error;
  }

  // open('wx') 成功 — 我们创建了文件。写入 ownerTag。
  // 分别捕获 write/close 错误，避免 finally 中 close 抛错覆盖 write 的根因错误。
  let writeError: unknown = null;
  try {
    await handle.writeFile(ownerTag, "utf8");
  } catch (error) {
    writeError = error;
  }

  let closeError: unknown = null;
  try {
    await handle.close();
  } catch (error) {
    closeError = error;
  }

  if (writeError !== null || closeError !== null) {
    const cleaned = await cleanupLockResidue(fs, lockPath, ownerTag);
    const cause = (writeError ?? closeError) as Error;
    const causeMsg = cause instanceof Error ? cause.message : String(cause);
    if (cleaned) {
      throw new Error(
        `导出锁写入/关闭失败，残留锁已自动清理（后续导出可正常重试）：${causeMsg}\n` +
        `锁路径：${lockPath}`,
      );
    } else {
      throw new Error(
        `导出锁写入/关闭失败，残留锁未能自动清理（所有权不明确或读取失败）：${causeMsg}\n` +
        `锁路径：${lockPath}\n` +
        `请手动核查锁文件内容：若为本进程残留（空或本进程 ownerTag）可安全删除后重跑；` +
        `若为他人锁请勿删除。`,
      );
    }
  }
}

// cleanupLockResidue：open('wx') 成功后 write/close 失败时清理自有残留锁。
// 返回 true 表示残留已清除（或本就不存在）；false 表示无法安全清除（保留为 fail-closed）。
export async function cleanupLockResidue(
  fs: PublishFs,
  lockPath: string,
  ownerTag: string,
): Promise<boolean> {
  let content: string | null = null;
  try {
    content = await fs.readFile(lockPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
    return false;
  }
  if (content === ownerTag || content === "") {
    try {
      await fs.unlink(lockPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
      return false;
    }
    return true;
  }
  return false;
}

// releaseExportLock：仅当锁内容仍是本进程 ownerTag 才删除，绝不误删他人锁。
export async function releaseExportLock(fs: PublishFs, lockPath: string, ownerTag: string) {
  let current: string | null = null;
  try {
    current = await fs.readFile(lockPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return;
  }
  if (current !== ownerTag) {
    return;
  }
  await fs.unlink(lockPath);
}

// publishOutputs：串行发布，备份优先，失败即精确回滚。
export async function publishOutputs(
  fs: PublishFs,
  outputDir: string,
  stagingDir: string,
  backupDir: string,
  shouldReplace: (fileName: string) => boolean = isGeneratedExportName,
) {
  await fs.mkdir(outputDir, { recursive: true });
  const existing = await fs.readdir(outputDir);
  const oldGenerated = existing.filter((fileName) => shouldReplace(fileName));

  const movedToBackup: string[] = [];
  const publishedFromStaging: string[] = [];

  try {
    // 1. 旧生成物 → 备份（串行）。
    for (const name of oldGenerated) {
      await fs.rename(path.join(outputDir, name), path.join(backupDir, name));
      movedToBackup.push(name);
    }
    // 2. 暂存产物 → 输出（串行）。
    const staged = await fs.readdir(stagingDir);
    for (const name of staged) {
      await fs.rename(path.join(stagingDir, name), path.join(outputDir, name));
      publishedFromStaging.push(name);
    }
  } catch (publishError) {
    // 回滚 a：清理 outputDir 中已落入的新产物（搬回 staging 或 rm）。
    for (const name of publishedFromStaging) {
      const p = path.join(outputDir, name);
      try {
        await fs.rename(p, path.join(stagingDir, name));
      } catch {
        try {
          await fs.rm(p, { force: true });
        } catch {
          // 尽力而为；若清理失败，下方 backup 恢复同名文件会因目标存在而失败，
          // 落入不完整回滚（保留备份），仍可人工恢复。
        }
      }
    }
    // 回滚 b：把已移入备份的旧产物搬回 outputDir。
    let rollbackFailed = false;
    for (const name of movedToBackup) {
      try {
        await fs.rename(path.join(backupDir, name), path.join(outputDir, name));
      } catch {
        rollbackFailed = true;
      }
    }
    if (rollbackFailed) {
      throw new ExportRollbackIncompleteError(backupDir, publishError);
    }
    // 回滚完整：删除 backupDir（旧产物已恢复原位），重抛原始发布失败。
    try {
      await fs.rm(backupDir, { recursive: true, force: true });
    } catch {
      // backupDir 删除失败不影响输出一致性；残留空目录无害，忽略。
    }
    throw publishError;
  }
}
