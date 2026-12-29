import { SlidersHorizontal, Smartphone, Volume2 } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { Button, isNarrow, Segmented, Switch, THEME_CHOICES, usePopover, useScrollLock, useThemeChoice, type ThemeChoice } from '../../design'
import { useT } from '../../i18n'
import type { AmbientKind, AmbientSettings } from '../../room/ambient'
import type { NotifyStatus } from '../../room/notify'
import { useRoomPref } from '../../room/prefs'
import { usePushAvailable } from '../../room/push'
import { wakeLockSupported } from '../../room/wakeLock'
import { useInstall } from '../useInstall'

export interface SettingsMenuProps {
  sound: boolean
  notify: NotifyStatus
  ambient: AmbientSettings
  onToggleSound: () => void
  onToggleNotify: () => void
  onAmbient: (next: AmbientSettings) => void
  /** Estilo do botão: branco sobre o tomate, contornado no resto. */
  variant: 'inverse' | 'outline'
}

const AMBIENT_OPTIONS: ('off' | AmbientKind)[] = ['off', 'lofi', 'rain', 'cafe', 'brown']

/**
 * Botão "Ajustes" do cabeçalho da sala e o painel que ele abre: som ambiente, sinais
 * sonoros, avisos do navegador, manter a tela ligada, confirmar antes de sair e tema.
 * Tudo vale só para quem está olhando.
 */
export function SettingsMenu({ sound, notify, ambient, onToggleSound, onToggleNotify, onAmbient, variant }: SettingsMenuProps) {
  const t = useT()
  const { open, setOpen, root, trigger } = usePopover()
  const [theme, setTheme] = useThemeChoice()
  const [keepAwake, setKeepAwake] = useRoomPref('keepAwake')
  const [confirmLeave, setConfirmLeave] = useRoomPref('confirmLeave')
  const install = useInstall()
  // Com push no servidor, os avisos também chegam com a aba fechada.
  const closedToo = usePushAvailable()
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  // No celular o painel cobre a largura da tela, como uma folha: o fundo trava, como num diálogo.
  // No computador ele é um menu sob o botão, e a página segue rolando.
  useScrollLock(open && isNarrow())

  // Ao abrir, o foco vai para o painel, para o leitor de tela anunciar "Ajustes".
  useEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true })
  }, [open])

  return (
    <div ref={root} className="relative">
      <Button
        ref={trigger}
        size="sm"
        variant={variant}
        className="max-sm:px-2.5"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        onClick={() => setOpen(!open)}
        icon={<SlidersHorizontal className="size-4" aria-hidden="true" />}
      >
        <span className="max-md:sr-only">{t.common.settings}</span>
      </Button>

      {open && (
        // Só no celular. Tocar fora do painel cai aqui e fecha, como o clique fora no computador.
        <div aria-hidden="true" className="scrim fixed inset-0 z-30 sm:hidden" onClick={() => setOpen(false)} />
      )}
      {open && (
        <div
          ref={panel}
          id={`${id}-panel`}
          role="dialog"
          aria-labelledby={`${id}-title`}
          tabIndex={-1}
          className="on-surface fixed inset-x-4 top-18 z-40 max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-5 text-left text-ink shadow-float focus:outline-none sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[22.5rem]"
        >
          <h2 id={`${id}-title`} className="title text-lg">
            {t.settings.title}
          </h2>

          <section className="mt-4" aria-labelledby={`${id}-ambient`}>
            <h3 id={`${id}-ambient`} className="text-sm font-extrabold">
              {t.settings.ambient}
            </h3>
            <Segmented
              label={t.settings.ambient}
              value={ambient.on ? ambient.kind : 'off'}
              columns={2}
              className="mt-2"
              options={AMBIENT_OPTIONS.map((value) => ({ value, label: t.settings.ambientOption[value] }))}
              onChange={(value) => onAmbient(value === 'off' ? { ...ambient, on: false } : { ...ambient, on: true, kind: value })}
            />
            <label className="mt-3 flex items-center gap-3">
              <Volume2 className="size-4 shrink-0 text-ink-soft" aria-hidden="true" />
              <span className="sr-only">{t.settings.volume}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(ambient.volume * 100)}
                disabled={!ambient.on}
                onChange={(event) => onAmbient({ ...ambient, volume: Number(event.target.value) / 100 })}
                className="h-6 w-full cursor-pointer accent-tomato disabled:cursor-not-allowed disabled:opacity-50"
              />
            </label>
            <p className="mt-2 text-xs text-ink-soft">
              {t.settings.ambientNote}
              {ambient.on && ambient.kind === 'lofi' && <> {t.settings.lofiCredit}</>}
              {ambient.on && ambient.kind === 'rain' && <> {t.settings.rainCredit}</>}
            </p>
          </section>

          <SwitchRow title={t.settings.cues} note={t.settings.cuesNote} checked={sound} onChange={onToggleSound} />

          {notify !== 'unsupported' && (
            <SwitchRow
              title={t.settings.notify}
              note={notify === 'denied' ? t.settings.notifyDenied : closedToo ? t.settings.notifyNoteClosed : t.settings.notifyNote}
              checked={notify === 'on'}
              disabled={notify === 'denied'}
              onChange={onToggleNotify}
            />
          )}

          {/* Só onde o navegador sabe segurar a tela: sem isso, o interruptor não faria nada. */}
          {wakeLockSupported() && (
            <SwitchRow
              title={t.settings.keepAwake}
              note={t.settings.keepAwakeNote}
              checked={keepAwake}
              onChange={() => setKeepAwake(!keepAwake)}
            />
          )}

          <SwitchRow
            title={t.settings.confirmLeave}
            note={t.settings.confirmLeaveNote}
            checked={confirmLeave}
            onChange={() => setConfirmLeave(!confirmLeave)}
          />

          <section className="mt-4 border-t border-line pt-4" aria-labelledby={`${id}-theme`}>
            <h3 id={`${id}-theme`} className="text-sm font-extrabold">
              {t.settings.theme}
            </h3>
            <Segmented<ThemeChoice>
              label={t.settings.theme}
              value={theme}
              className="mt-2"
              options={THEME_CHOICES.map((value) => ({ value, label: t.common.themeOption[value] }))}
              onChange={setTheme}
            />
          </section>

          {install.mode !== 'none' && (
            <section className="mt-4 border-t border-line pt-4" aria-labelledby={`${id}-app`}>
              <h3 id={`${id}-app`} className="text-sm font-extrabold">
                {t.install.settingsTitle}
              </h3>
              <p className="mt-1 text-xs text-ink-soft">{t.install.settingsNote}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                icon={<Smartphone className="size-4" aria-hidden="true" />}
                onClick={install.start}
              >
                {t.install.settingsButton}
              </Button>
            </section>
          )}
          {install.guide}
        </div>
      )}
    </div>
  )
}

function SwitchRow({
  title,
  note,
  checked,
  disabled,
  onChange,
}: {
  title: string
  note: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
}) {
  const id = useId()
  return (
    <div className="mt-4 flex items-start justify-between gap-4 border-t border-line pt-4">
      <div className="min-w-0">
        <p id={`${id}-label`} className="text-sm font-extrabold">
          {title}
        </p>
        <p id={`${id}-note`} className="mt-1 text-xs text-ink-soft">
          {note}
        </p>
      </div>
      <Switch
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-note`}
        className="mt-0.5"
      />
    </div>
  )
}
