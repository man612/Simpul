import React, { useMemo, useState, useDeferredValue, useEffect } from "react";
import { Search, ChevronRight, FolderOpen, Plus } from "lucide-react";
import { AssetArt } from "../../asset-art";
import { kindLabel, sysLabel, fmt, kinds, systems } from "../../model";
import { searchableRecord } from "../../context-model";
import { ChipRail } from "../../motion-system";
import { LibraryGroups } from "../../polished-ui";
import { Button } from "../../components/ActionButton";
const libraryKinds = new Set(["note", "reference", "wiring", "template"]);
const cache = new WeakMap();
function searchText(r) {
  if (!cache.has(r)) cache.set(r, searchableRecord(r));
  return cache.get(r);
}
const RecordRow = React.memo(function RecordRow({ record: r, onOpen }) {
  return (
    <button
      type="button"
      className="record"
      data-motion="press"
      onClick={() => onOpen(r)}
    >
      <AssetArt record={r} size={54} />
      <span className="grow">
        <b>{r.name}</b>
        <small>
          {kindLabel(r.kind)}
          {r.system ? " · " + sysLabel(r.system) : ""}
          {r.status ? " · " + r.status : ""}
          {r.kind === "cable" ? " · " + fmt(r.actual || r.estimate) + " m" : ""}
        </small>
      </span>
      <ChevronRight size={17} />
    </button>
  );
});
export default function RecordBrowser({
  page,
  data,
  idx,
  filter,
  setFilter,
  query,
  setQuery,
  openProject,
  openLocation,
  onDetail,
  onCreate,
}) {
  const deferred = useDeferredValue(query),
    [limit, L] = useState(24);
  const base = useMemo(
    () =>
      page === "library" ? data.filter((r) => libraryKinds.has(r.kind)) : data,
    [data, page],
  );
  const results = useMemo(() => {
    const q = deferred.trim().toLowerCase();
    return base
      .filter(
        (r) =>
          (filter === "all" || r.kind === filter || r.system === filter) &&
          (!q || searchText(r).includes(q)),
      )
      .slice()
      .reverse();
  }, [base, filter, deferred]);
  const options = useMemo(
    () => [
      ["all", "Semua"],
      ...Object.entries(kinds)
        .filter(([k]) => page !== "library" || libraryKinds.has(k))
        .map(([k, v]) => [k, v[0]]),
      ...systems.map((s) => [s[0], s[1]]),
    ],
    [page],
  );
  useEffect(() => L(24), [filter, deferred, page]);
  const open = React.useCallback(
    (r) => {
      if (r.kind === "project") openProject(r.id);
      else if (
        ["location", "site"].includes(r.kind) &&
        idx.locations.some((g) => g.id === r.id)
      )
        openLocation(r.id);
      else onDetail(r.id);
    },
    [idx, openProject, openLocation, onDetail],
  );
  return (
    <>
      {page === "library" && (
        <LibraryGroups data={data} filter={filter} setFilter={setFilter} />
      )}
      <div className="search">
        <Search size={18} />
        <input
          aria-label="Cari data"
          placeholder="Cari nama, lokasi, detail."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ChipRail options={options} value={filter} onChange={setFilter} />
      <div className="sectionhead">
        <h2>Hasil pencarian</h2>
        <small>{results.length} data</small>
      </div>
      <div className="surface list record-page" aria-busy={query !== deferred}>
        {results.slice(0, limit).map((r) => (
          <RecordRow key={r.id} record={r} onOpen={open} />
        ))}
        {!results.length && (
          <div className="empty">
            <FolderOpen size={32} />
            <b>Belum ada data</b>
            <small>Tambahkan catatan atau titik instalasi.</small>
          </div>
        )}
      </div>
      {results.length > limit && (
        <Button secondary onClick={() => L((n) => n + 24)}>
          Tampilkan {Math.min(24, results.length - limit)} lagi · {limit}/
          {results.length}
        </Button>
      )}
      <Button onClick={onCreate}>
        <Plus size={18} /> Tambah data
      </Button>
    </>
  );
}
