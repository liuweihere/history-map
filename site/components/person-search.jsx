"use client";

import React, { useEffect, useId, useMemo, useState } from "react";

import { matchPeople, normalizeQuery } from "../lib/footprint-search.js";

/**
 * 人物搜索框 + 下拉（spec 0001 §4.2 / §4.4）。
 *
 * 受控交互组件，不读文件、不碰地图：
 * - `role="combobox"` + `aria-expanded` + `aria-autocomplete="list"`；
 * - 下拉 `role="listbox"`，每项 `role="option"` + `aria-selected`；
 * - `↓/↑` 移动高亮、`Enter` 选中、`Esc` 先关下拉、下拉已关时触发
 *   `onEscapeEmpty()`（父级据此退出足迹态）；
 * - 点 × 或退格删空 → `onClear()`；
 * - 点选项与按 Enter 走同一个 `onSelect(personId)` 路径；
 * - 只渲染文本节点，不注入 HTML。
 *
 * @param {object[]} index  buildSearchIndex(people) 的输出
 * @param {function} onSelect  (personId) => void
 * @param {function} [onClear]  清空输入（× 或退格删空）时调用
 * @param {function} [onEscapeEmpty]  下拉已关时按 Esc 调用（退出足迹态）
 * @param {boolean} [disabled]
 * @param {string} [disabledHint]
 * @param {object|null} [activePerson]  当前足迹人物；变化时输入框回显其姓名，退出后清空
 */
export function PersonSearch({
  index = [],
  onSelect,
  onClear,
  onEscapeEmpty,
  disabled = false,
  disabledHint = "",
  activePerson = null,
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;

  const matches = useMemo(() => matchPeople(index, query), [index, query]);
  const showList = !disabled && open && matches.length > 0;
  const activeIndex = matches.length ? Math.min(highlight, matches.length - 1) : -1;
  const optionId = (i) => `${baseId}-option-${i}`;

  // 外部进入/切换足迹人物：回显姓名并收起下拉；退出足迹后清空。
  // 故事态置灰时清空输入，让 disabledHint（「阅读故事时不可切换人物」）可见。
  useEffect(() => {
    setOpen(false);
    if (disabled) {
      setQuery("");
      return;
    }
    if (activePerson?.name) {
      setQuery(activePerson.name);
      return;
    }
    setQuery("");
  }, [activePerson?.person_id, activePerson?.name, disabled]);

  const choose = (person) => {
    if (!person || disabled) return;
    setQuery(person.name ?? "");
    setOpen(false);
    onSelect?.(person.person_id);
  };

  const clear = () => {
    if (disabled) return;
    setQuery("");
    setOpen(false);
    onClear?.();
  };

  const handleChange = (event) => {
    const value = event.target.value;
    setQuery(value);
    setHighlight(0);
    const normalized = normalizeQuery(value);
    setOpen(normalized.length > 0);
    if (normalized.length === 0) onClear?.();
  };

  const handleKeyDown = (event) => {
    if (disabled) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!showList) {
        if (matches.length > 0) {
          setOpen(true);
          setHighlight(0);
        }
        return;
      }
      setHighlight((current) => Math.min(current + 1, matches.length - 1));
      return;
    }
    if (event.key === "ArrowUp") {
      if (!showList) return;
      event.preventDefault();
      setHighlight((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Enter") {
      if (!showList) return;
      event.preventDefault();
      choose(matches[activeIndex]);
      return;
    }
    if (event.key === "Escape") {
      if (showList) {
        event.preventDefault();
        setOpen(false);
        return;
      }
      onEscapeEmpty?.();
    }
  };

  const metaLine = (person) => {
    const dynasty = person.dynasty_label ?? "";
    const lifespan = person.lifespan ?? "";
    if (person.has_footprint === false) {
      return `${dynasty} · ${lifespan} · 暂未收录足迹 · ${person.poemCount ?? 0} 首`;
    }
    return `${dynasty} · ${lifespan} · ${person.stopCount ?? 0} 站`;
  };

  return (
    <div className={`person-search${disabled ? " is-disabled" : ""}`}>
      <div className="person-search__field">
        <input
          className="person-search__input"
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-autocomplete="list"
          aria-controls={showList ? listboxId : undefined}
          aria-activedescendant={
            showList && activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          aria-label="搜诗人"
          placeholder={disabled ? disabledHint : "搜诗人（如：李白、李太白）"}
          value={query}
          disabled={disabled}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={() => setOpen(false)}
        />
        {query && !disabled ? (
          <button
            type="button"
            className="person-search__clear"
            aria-label="清空搜索"
            onClick={clear}
          >
            ×
          </button>
        ) : null}
      </div>

      {showList ? (
        <ul className="person-search__list" id={listboxId} role="listbox" aria-label="诗人检索结果">
          {matches.map((person, i) => (
            <li
              key={person.person_id || `${baseId}-${i}`}
              id={optionId(i)}
              role="option"
              aria-selected={i === activeIndex}
              className={`person-search__option${i === activeIndex ? " is-active" : ""}`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setHighlight(i)}
              onClick={() => choose(person)}
            >
              <span className="person-search__name">{person.name}</span>
              <span className="person-search__meta">{metaLine(person)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
