import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import type { ShelfEntry, ShelfEntryInput } from '../../../shared/contracts'

interface EditorState {
  mode: 'url' | 'note'
  entry?: ShelfEntry
}

function defaultIcon(entry: ShelfEntry): string {
  if (entry.kind === 'folder') return '⌁'
  if (entry.kind === 'url') return '↗'
  if (entry.kind === 'note') return '✦'
  return '◇'
}

export function ShelfWidget() {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [entries, setEntries] = useState<ShelfEntry[]>([])
  const [dragActive, setDragActive] = useState(false)
  const [draggedId, setDraggedId] = useState<string>()
  const [editor, setEditor] = useState<EditorState>()
  const [message, setMessage] = useState('把资料拖到这里')
  const [brokenIds, setBrokenIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    void window.gravityDesk.shelf.list().then(setEntries)
    return window.gravityDesk.events.onShelfChanged(setEntries)
  }, [])

  async function addDroppedFiles(event: DragEvent): Promise<void> {
    const paths = window.gravityDesk.files.getDroppedPaths(Array.from(event.dataTransfer.files))
    if (!paths.length) return
    const updated = await window.gravityDesk.shelf.addPaths(paths)
    setEntries(updated)
    setMessage(`${paths.length} 个资料已放上书架`)
  }

  async function openEntry(entry: ShelfEntry): Promise<void> {
    if (entry.kind === 'note') {
      setEditor({ mode: 'note', entry })
      return
    }
    const result = await window.gravityDesk.shelf.open(entry.id)
    if (!result.ok) {
      setBrokenIds((current) => new Set(current).add(entry.id))
      setMessage(result.error ?? '这个引用已经失效')
    }
  }

  async function reorderBefore(targetId: string): Promise<void> {
    if (!draggedId || draggedId === targetId) return
    const ids = entries.map((entry) => entry.id)
    const sourceIndex = ids.indexOf(draggedId)
    const targetIndex = ids.indexOf(targetId)
    if (sourceIndex < 0 || targetIndex < 0) return
    ids.splice(sourceIndex, 1)
    ids.splice(targetIndex, 0, draggedId)
    setEntries(await window.gravityDesk.shelf.reorder(ids))
    setDraggedId(undefined)
  }

  async function removeEntry(entry: ShelfEntry): Promise<void> {
    await window.gravityDesk.shelf.remove(entry.id)
    setMessage(`已从书架移除“${entry.title}”，原文件未改动`)
  }

  return (
    <main
      className={`shelf-widget ${dragActive ? 'is-dragging' : ''}`}
      onDragEnter={(event) => {
        event.preventDefault()
        if (event.dataTransfer.types.includes('Files')) setDragActive(true)
      }}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = event.dataTransfer.files.length ? 'copy' : 'move'
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragActive(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragActive(false)
        if (event.dataTransfer.files.length) void addDroppedFiles(event)
      }}
    >
      <header className="shelf-topline">
        <div className="widget-drag-handle shelf-handle" aria-label="拖动书架">
          <span />
          <span />
          <span />
        </div>
        <div className="shelf-label">
          <span className="shelf-mark">GRAVITY</span>
          <span className="shelf-message">{dragActive ? '释放以添加引用' : message}</span>
        </div>
        <div className="shelf-actions">
          <button
            className="widget-icon-button"
            type="button"
            title="添加网址或笔记"
            onClick={() => setEditor({ mode: 'url' })}
          >
            ＋
          </button>
          <button
            className="widget-icon-button"
            type="button"
            title="设置"
            onClick={() => void window.gravityDesk.widget.showSettings()}
          >
            ⚙
          </button>
        </div>
      </header>

      <div
        ref={scrollerRef}
        className="shelf-scroll"
        onWheel={(event) => {
          if (!scrollerRef.current) return
          scrollerRef.current.scrollLeft += event.deltaY || event.deltaX
        }}
      >
        {entries.length === 0 ? (
          <div className="shelf-empty">
            <span className="empty-orbit" />
            <strong>你的悬浮书架</strong>
            <small>拖入文件、文件夹，或点右上角添加网址与笔记</small>
          </div>
        ) : null}

        {entries.map((entry) => (
          <article
            className={`shelf-book ${brokenIds.has(entry.id) ? 'is-broken' : ''}`}
            draggable
            key={entry.id}
            style={{ '--book-accent': entry.accent } as React.CSSProperties}
            title={`${entry.title}\n双击打开`}
            onDragStart={(event) => {
              setDraggedId(entry.id)
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('application/x-gravity-shelf-id', entry.id)
            }}
            onDragEnd={() => setDraggedId(undefined)}
            onDragOver={(event) => {
              if (draggedId) event.preventDefault()
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.files.length) {
                event.preventDefault()
                event.stopPropagation()
                void reorderBefore(entry.id)
              }
            }}
            onDoubleClick={() => void openEntry(entry)}
          >
            <button
              className="book-remove"
              type="button"
              title="仅从书架移除"
              onClick={(event) => {
                event.stopPropagation()
                void removeEntry(entry)
              }}
            >
              ×
            </button>
            <div className="book-glow" />
            <div className="book-icon">
              {entry.icon?.startsWith('data:') ? (
                <img src={entry.icon} alt="" draggable={false} />
              ) : (
                <span>{entry.icon || defaultIcon(entry)}</span>
              )}
            </div>
            <div className="book-title">{entry.title}</div>
            <div className="book-kind">{entry.kind.toUpperCase()}</div>
            {brokenIds.has(entry.id) ? <span className="broken-dot" title="引用已失效" /> : null}
          </article>
        ))}

        {entries.length > 0 ? (
          <button className="shelf-add-card" type="button" onClick={() => setEditor({ mode: 'url' })}>
            <span>＋</span>
            <small>添加</small>
          </button>
        ) : null}
      </div>

      <div className="shelf-base">
        <span />
      </div>

      {editor ? (
        <ShelfEditor
          state={editor}
          onCancel={() => setEditor(undefined)}
          onSaved={(text) => {
            setEditor(undefined)
            setMessage(text)
          }}
        />
      ) : null}
    </main>
  )
}

function ShelfEditor({
  state,
  onCancel,
  onSaved
}: {
  state: EditorState
  onCancel(): void
  onSaved(message: string): void
}) {
  const [mode, setMode] = useState<'url' | 'note'>(state.mode)
  const [title, setTitle] = useState(state.entry?.title ?? '')
  const [target, setTarget] = useState(state.entry?.target ?? 'https://')
  const [content, setContent] = useState(state.entry?.content ?? '')
  const [icon, setIcon] = useState(
    state.entry?.icon && !state.entry.icon.startsWith('data:') ? state.entry.icon : ''
  )
  const [error, setError] = useState<string>()

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    try {
      if (state.entry) {
        await window.gravityDesk.shelf.update(state.entry.id, {
          title,
          content,
          target,
          icon
        })
        onSaved(`“${title || state.entry.title}”已更新`)
        return
      }
      const input: ShelfEntryInput =
        mode === 'url'
          ? { kind: 'url', title, target, icon }
          : { kind: 'note', title, content, icon }
      await window.gravityDesk.shelf.add(input)
      onSaved(`“${title || (mode === 'url' ? '新网址' : '新笔记')}”已加入书架`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败')
    }
  }

  return (
    <div className="shelf-editor-backdrop">
      <form className="shelf-editor" onSubmit={(event) => void save(event)}>
        {!state.entry ? (
          <div className="editor-tabs">
            <button
              type="button"
              className={mode === 'url' ? 'is-active' : ''}
              onClick={() => setMode('url')}
            >
              网址
            </button>
            <button
              type="button"
              className={mode === 'note' ? 'is-active' : ''}
              onClick={() => setMode('note')}
            >
              笔记
            </button>
          </div>
        ) : null}
        <input
          autoFocus
          maxLength={160}
          placeholder="标题"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <input
          className="editor-icon-input"
          maxLength={12}
          placeholder="图标，例如 📘"
          value={icon}
          onChange={(event) => setIcon(event.target.value)}
        />
        {mode === 'url' ? (
          <input
            placeholder="https://..."
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        ) : (
          <textarea
            placeholder="写下资料摘要或备忘…"
            value={content}
            onChange={(event) => setContent(event.target.value)}
          />
        )}
        {error ? <p className="editor-error">{error}</p> : null}
        <div className="editor-actions">
          <button type="button" onClick={onCancel}>
            取消
          </button>
          <button type="submit">保存</button>
        </div>
      </form>
    </div>
  )
}
