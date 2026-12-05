import { useEffect, useRef, useState } from "react";
import ColorPicker from "./ColorPicker.jsx";
import ConfirmModal from "./ConfirmModal.jsx";
import { useDisc } from "../context/DiscContext.jsx";
import "./CollectionsPanel.css";

const COLOR_PICKER_WIDTH = 190;
const COLOR_PICKER_HEIGHT = 130;

export default function CollectionsPanel() {
  const {
    activeFolderId,
    setActiveFolderId,
    collections,
    onCreateCollection,
    onRenameCollection,
    onDeleteCollection,
    onSetCollectionColor,
    generatedCollections,
    smartScanProgress,
    hasScannedBefore,
    onSmartScan,
  } = useDisc();
  const [generatedOpen, setGeneratedOpen] = useState(
    () => localStorage.getItem("disc.generatedCollectionsOpen") !== "false"
  );
  function toggleGeneratedOpen() {
    setGeneratedOpen((open) => {
      localStorage.setItem("disc.generatedCollectionsOpen", String(!open));
      return !open;
    });
  }

  const [editingCollectionId, setEditingCollectionId] = useState(null);
  const [deleteCollectionTarget, setDeleteCollectionTarget] = useState(null);
  const [collectionColorPicker, setCollectionColorPicker] = useState(null); // { collectionId, x, y, color } | null
  const collectionInputRef = useRef(null);

  useEffect(() => {
    if (editingCollectionId) {
      collectionInputRef.current?.focus();
      collectionInputRef.current?.select();
    }
  }, [editingCollectionId]);

  function createCollection() {
    const id = onCreateCollection("New Collection");
    setActiveFolderId(id);
    setEditingCollectionId(id);
  }

  function openCollectionColorPicker(e, collection) {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setCollectionColorPicker({
      collectionId: collection.id,
      x: Math.min(rect.left, window.innerWidth - COLOR_PICKER_WIDTH - 8),
      y: Math.min(rect.bottom + 4, window.innerHeight - COLOR_PICKER_HEIGHT - 8),
      color: collection.color,
    });
  }

  return (
    <div className="collections-panel">
      <div className="collections-panel__heading">
        <span>Collections</span>
        <button
          className="collections-panel__add"
          title="New collection"
          onClick={createCollection}
        >
          +
        </button>
      </div>

      <div className="collections-panel__list-area">
        <div className="collections-panel__list">
          {collections.map((c) => (
            <div key={c.id} className="collections-panel__row">
              {editingCollectionId === c.id ? (
                <input
                  ref={collectionInputRef}
                  className="collections-panel__rename-input"
                  defaultValue={c.name}
                  onBlur={(e) => {
                    onRenameCollection(c.id, e.target.value);
                    setEditingCollectionId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setEditingCollectionId(null);
                  }}
                />
              ) : (
                <>
                  <button
                    className="collections-panel__color-dot"
                    style={{ background: c.color ?? "var(--text-tertiary)", color: c.color ?? "var(--text-tertiary)" }}
                    title="Change collection color"
                    onClick={(e) => openCollectionColorPicker(e, c)}
                  />
                  <button
                    className={
                      "collections-panel__item" +
                      (activeFolderId === c.id ? " collections-panel__item--active" : "")
                    }
                    onClick={() => setActiveFolderId(c.id)}
                    onDoubleClick={() => setEditingCollectionId(c.id)}
                  >
                    <span className="collections-panel__item-name">{c.name}</span>
                  </button>
                  <span className="collections-panel__count">{c.trackIds.length}</span>
                  <button
                    className="collections-panel__delete"
                    title="Delete collection"
                    onClick={() => setDeleteCollectionTarget(c)}
                  >
                    ×
                  </button>
                </>
              )}
            </div>
          ))}
          {collections.length === 0 && (
            <div className="collections-panel__empty">
              No collections yet — right-click any track (or select
              several) and "+ Add to Collection".
            </div>
          )}

          {/* Generated collections: built from Smart Scan's tag data (see
              src/collections/smartCollections.js). Always below the user's
              own collections, read-only, grouped by what they're based on. */}
          <div className="collections-panel__generated-heading">
            <button
              className="collections-panel__generated-toggle"
              onClick={toggleGeneratedOpen}
              title={generatedOpen ? "Hide generated collections" : "Show generated collections"}
            >
              <span className={"collections-panel__chevron" + (generatedOpen ? " collections-panel__chevron--open" : "")}>▸</span>
              Generated
            </button>
            <button
              className="collections-panel__scan"
              disabled={Boolean(smartScanProgress)}
              onClick={(e) => onSmartScan({ rescanAll: e.shiftKey })}
              title="Read every track's tags (genre, mood, energy, BPM, year, artist) and build collections from them · Shift-click to re-read everything"
            >
              {smartScanProgress
                ? `Scanning ${smartScanProgress.done}/${smartScanProgress.total}`
                : hasScannedBefore
                ? "Rescan"
                : "Smart Scan"}
            </button>
          </div>
          {generatedOpen && !hasScannedBefore && !smartScanProgress && (
            <div className="collections-panel__empty">
              Smart Scan reads the tags inside your tracks and groups them
              into collections by mood, genre, tempo, length, franchise and
              more.
            </div>
          )}
          {generatedOpen &&
            generatedCollections.map((c, i) => (
              <div key={c.id}>
                {(i === 0 || generatedCollections[i - 1].category !== c.category) && (
                  <div className="collections-panel__category">{c.category}</div>
                )}
                <div className="collections-panel__row">
                  <span className="collections-panel__generated-dot" />
                  <button
                    className={
                      "collections-panel__item" +
                      (activeFolderId === c.id ? " collections-panel__item--active" : "")
                    }
                    onClick={() => setActiveFolderId(c.id)}
                    title={`Generated from track tags · ${c.trackIds.length} tracks`}
                  >
                    <span className="collections-panel__item-name">{c.name}</span>
                  </button>
                  <span className="collections-panel__count">{c.trackIds.length}</span>
                </div>
              </div>
            ))}
        </div>
      </div>

      {deleteCollectionTarget && (
        <ConfirmModal
          title="Delete collection"
          message={`Delete "${deleteCollectionTarget.name}"? This won't delete any mp3 files or remove them from anywhere else — just this collection.`}
          confirmLabel="Delete"
          onConfirm={() => {
            onDeleteCollection(deleteCollectionTarget.id);
            if (activeFolderId === deleteCollectionTarget.id) setActiveFolderId("favorites");
            setDeleteCollectionTarget(null);
          }}
          onCancel={() => setDeleteCollectionTarget(null)}
        />
      )}

      {collectionColorPicker && (
        <ColorPicker
          x={collectionColorPicker.x}
          y={collectionColorPicker.y}
          color={collectionColorPicker.color}
          onChange={(color) =>
            onSetCollectionColor(collectionColorPicker.collectionId, color)
          }
          onClose={() => setCollectionColorPicker(null)}
        />
      )}
    </div>
  );
}
