"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { ExplorationStage } from "./exploration-stage";
import { StarRaftJournal } from "./star-raft-journal";
import { createStageSession } from "../lib/stage-session";

const EMPTY_FOOTPRINT = {
  people: [],
  poemsById: new Map(),
  peopleById: new Map(),
};

/**
 * 统一地图舞台入口（spec 0001 §4.1 三态；ADR 0021 舞台会话）。
 *
 * 舞台常驻：始终只渲染一个 ExplorationStage（内含唯一 MapLibre 实例）。
 * 本组件只持有单一舞台会话（`createStageSession`），不再维护 `restoreRequest` /
 * `pendingPoem` / nonce ref，也不再手写重复的进退态逻辑。
 */
export function HistoryAtlasApp({
  entries,
  footprint = EMPTY_FOOTPRINT,
  searchIndex = [],
}) {
  const [session] = useState(() => createStageSession({ entries, footprint }));

  useEffect(() => {
    session.syncCatalog({ entries, footprint });
  }, [session, entries, footprint]);

  const snap = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );

  return (
    <main className="atlas-shell atlas-shell--explore">
      <div className="atlas-shell__grain" />
      <header className="atlas-topbar atlas-topbar--explore">
        <p className="atlas-kicker">小星星的历史漫游</p>
        <div className="atlas-topbar__title">
          <h1>{snap.app.title}</h1>
        </div>
        <div className="atlas-topbar__trailing">
          <StarRaftJournal
            entries={snap.app.raftEntries}
            onOpenPoem={session.openPoemFromJournal}
          />
        </div>
      </header>

      <ExplorationStage
        session={session}
        entries={snap.app.chronicleEntries}
        footprintIndex={searchIndex}
        poemsById={footprint.poemsById}
      />
    </main>
  );
}
