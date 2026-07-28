import { useEffect, useState, type ReactNode } from 'react'
import { GRAVITY_DESK_BUILD_ID } from '../../../shared/build-info'
import type { AppSettings, SettingsPatch } from '../../../shared/contracts'

export function SettingsView() {
  const [settings, setSettings] = useState<AppSettings>()
  const [appliedSettings, setAppliedSettings] = useState<AppSettings>()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const acceptSettings = (next: AppSettings) => {
      setSettings(next)
      setAppliedSettings(next)
    }
    void window.gravityDesk.settings.get().then(acceptSettings)
    return window.gravityDesk.events.onSettingsChanged(acceptSettings)
  }, [])

  function stage(patch: SettingsPatch): void {
    setSettings((current) => (current ? mergeSettingsPatch(current, patch) : current))
  }

  async function apply(): Promise<void> {
    if (!settings) return
    setSaving(true)
    try {
      const applied = await window.gravityDesk.settings.update({
        privacyAcknowledged: settings.privacyAcknowledged,
        lensEnabled: settings.lensEnabled,
        soundEnabled: settings.soundEnabled,
        launchAtLogin: settings.launchAtLogin,
        blackHole: settings.blackHole,
        shelf: settings.shelf
      })
      setSettings(applied)
      setAppliedSettings(applied)
    } finally {
      setSaving(false)
    }
  }

  async function updateImmediately(patch: SettingsPatch): Promise<void> {
    setSaving(true)
    try {
      const applied = await window.gravityDesk.settings.update(patch)
      setSettings(applied)
      setAppliedSettings(applied)
    } finally {
      setSaving(false)
    }
  }

  if (!settings) {
    return <div className="settings-loading">正在唤醒 GravityDesk…</div>
  }

  const hasPendingChanges =
    Boolean(appliedSettings) && JSON.stringify(settings) !== JSON.stringify(appliedSettings)

  return (
    <main className="settings-view">
      <header className="settings-hero">
        <div className="settings-logo">
          <span className="logo-ring" />
          <span className="logo-core" />
        </div>
        <div>
          <span className="eyebrow">DESKTOP GRAVITY SYSTEM</span>
          <h1>GravityDesk</h1>
          <p>让桌面上的资料拥有一个更自然的去处。</p>
        </div>
        <span className={`save-state ${saving ? 'is-saving' : ''}`}>
          {saving ? '保存中' : '已保存'}
        </span>
        <button
          className={`settings-apply ${hasPendingChanges ? 'has-changes' : ''}`}
          type="button"
          disabled={!hasPendingChanges || saving}
          onClick={() => void apply()}
        >
          {saving ? '应用中…' : hasPendingChanges ? '应用' : '已应用'}
        </button>
      </header>

      {!settings.privacyAcknowledged ? (
        <section className="privacy-card">
          <div className="privacy-orbit">◎</div>
          <div>
            <h2>启用真实桌面透镜</h2>
            <p>
              黑洞会实时读取当前显示器的本地画面，在显卡中计算引力透镜。画面只存在于内存，不会保存、上传或发送给任何服务；锁屏、休眠或全屏程序出现时会停止读取。
            </p>
            <button
              type="button"
              onClick={() =>
                void updateImmediately({ privacyAcknowledged: true, lensEnabled: true })
              }
            >
              我知道了，启用透镜
            </button>
          </div>
        </section>
      ) : null}

      <section className="settings-section">
        <div className="section-heading">
          <span>01</span>
          <div>
            <h2>桌面组件</h2>
            <p>组件可以分别显示、缩放和调整透明度。</p>
          </div>
        </div>

        <WidgetSettings
          title="黑洞回收站"
          description="真实透镜、吸积盘和文件吞噬动画"
          preferences={settings.blackHole}
          onVisible={(visible) => stage({ blackHole: { visible } })}
          onScale={(scale) => stage({ blackHole: { scale } })}
          onOpacity={(opacity) => stage({ blackHole: { opacity } })}
        />
        <WidgetSettings
          title="悬浮书架"
          description="文件、文件夹、网址和笔记的引用架"
          preferences={settings.shelf}
          onVisible={(visible) => stage({ shelf: { visible } })}
          onScale={(scale) => stage({ shelf: { scale } })}
          onOpacity={(opacity) => stage({ shelf: { opacity } })}
        />
      </section>

      <section className="settings-section">
        <div className="section-heading">
          <span>02</span>
          <div>
            <h2>体验与功耗</h2>
            <p>插电时优先画质，使用电池时自动降低帧率。</p>
          </div>
        </div>
        <SettingRow
          title="真实桌面透镜"
          description="关闭后仍保留黑洞与吸积盘，但不读取或扭曲桌面画面。"
        >
          <Toggle
            checked={settings.lensEnabled}
            onChange={(checked) => stage({ lensEnabled: checked })}
          />
        </SettingRow>
        <SettingRow title="轻微音效" description="默认静音；开启后在吞噬成功时播放低频反馈。">
          <Toggle
            checked={settings.soundEnabled}
            onChange={(checked) => stage({ soundEnabled: checked })}
          />
        </SettingRow>
        <SettingRow title="随 Windows 启动" description="登录后自动恢复组件位置和书架内容。">
          <Toggle
            checked={settings.launchAtLogin}
            onChange={(checked) => stage({ launchAtLogin: checked })}
          />
        </SettingRow>
      </section>

      <section className="settings-footnote">
        <span className="status-dot" />
        <div>
          <strong>所有数据都保存在本机</strong>
          <p>书架只保存引用。移除书架条目不会删除原文件。</p>
        </div>
        <code className="build-id">{GRAVITY_DESK_BUILD_ID}</code>
      </section>
    </main>
  )
}

function mergeSettingsPatch(current: AppSettings, patch: SettingsPatch): AppSettings {
  return {
    ...current,
    ...patch,
    blackHole: patch.blackHole
      ? { ...current.blackHole, ...patch.blackHole }
      : current.blackHole,
    shelf: patch.shelf ? { ...current.shelf, ...patch.shelf } : current.shelf
  }
}

function WidgetSettings({
  title,
  description,
  preferences,
  onVisible,
  onScale,
  onOpacity
}: {
  title: string
  description: string
  preferences: AppSettings['blackHole']
  onVisible(value: boolean): void
  onScale(value: number): void
  onOpacity(value: number): void
}) {
  return (
    <article className="widget-settings-card">
      <div className="widget-settings-title">
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <Toggle checked={preferences.visible} onChange={onVisible} />
      </div>
      <label className="settings-slider">
        <span>大小</span>
        <input
          type="range"
          min="0.7"
          max="1.5"
          step="0.05"
          value={preferences.scale}
          onChange={(event) => onScale(Number(event.target.value))}
        />
        <output>{Math.round(preferences.scale * 100)}%</output>
      </label>
      <label className="settings-slider">
        <span>透明度</span>
        <input
          type="range"
          min="0.35"
          max="1"
          step="0.05"
          value={preferences.opacity}
          onChange={(event) => onOpacity(Number(event.target.value))}
        />
        <output>{Math.round(preferences.opacity * 100)}%</output>
      </label>
    </article>
  )
}

function SettingRow({
  title,
  description,
  children
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <div className="setting-row">
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {children}
    </div>
  )
}

function Toggle({
  checked,
  onChange
}: {
  checked: boolean
  onChange(value: boolean): void
}) {
  return (
    <button
      className={`toggle ${checked ? 'is-on' : ''}`}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}
