// Cinderloom — in-battle "Sound & Motion" settings: Animations Full/Reduced,
// Music and SFX volume + mute (each persisted in localStorage).
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { musicEngine, soundEngine } from '../../audio';
import { SoundMutedIcon, SoundOnIcon } from '../components/UiIcons';
import { hasAnimPref, setAnimMode, useAnimMode } from './fx/settings';

function VolumeRow({ label, muted, volume, onMute, onVolume, testId }: { label: string; muted: boolean; volume: number; onMute: () => void; onVolume: (v: number) => void; testId: string }): ReactElement {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onMute}
        aria-pressed={!muted}
        aria-label={muted ? `Unmute ${label}` : `Mute ${label}`}
        title={muted ? `Unmute ${label}` : `Mute ${label}`}
        className="pill-toggle flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
        data-active={!muted}
        data-testid={`${testId}-mute`}
      >
        {muted ? <SoundMutedIcon className="h-4 w-4" /> : <SoundOnIcon className="h-4 w-4" />}
      </button>
      <span className="w-[62px] shrink-0 font-display text-[11px] font-bold tracking-wider text-[#e9dfca] uppercase">{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(volume * 100)}
        onChange={(e) => onVolume(Number(e.target.value) / 100)}
        aria-label={`${label} volume`}
        className="h-1.5 min-w-0 flex-1 cursor-pointer accent-amber-400"
        data-testid={`${testId}-volume`}
      />
      <span className="w-8 shrink-0 text-right text-[10px] text-[#a89d86] tabular-nums">{muted ? 'off' : `${Math.round(volume * 100)}%`}</span>
    </div>
  );
}

function Seg({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: ReactNode; title: string }): ReactElement {
  return (
    <button type="button" data-active={active} aria-pressed={active} onClick={onClick} title={title} className="pill-toggle flex-1 rounded-full px-3 py-1 font-display text-[11px] font-bold">
      {children}
    </button>
  );
}

/** Header button + popover. */
export function BattleSettingsButton(): ReactElement {
  const [open, setOpen] = useState(false);
  const anim = useAnimMode();
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => musicEngine.subscribe(rerender), []);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const allMuted = soundEngine.isMuted() && musicEngine.isMuted();
  return (
    <div ref={wrap} className="relative">
      <button
        type="button"
        onClick={() => {
          soundEngine.resume();
          setOpen((o) => !o);
        }}
        title="Sound & motion settings"
        aria-label="Sound & motion settings"
        aria-expanded={open}
        data-active={open || undefined}
        className="pill-toggle flex h-7 min-w-7 items-center justify-center rounded-full px-2 font-display text-[11px] font-bold"
        data-testid="battle-settings"
      >
        {allMuted ? <SoundMutedIcon className="h-4 w-4" /> : <SoundOnIcon className="h-4 w-4" />}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Sound & motion"
          className="panel-brass absolute top-9 right-0 z-[60] flex w-[290px] animate-pop-in flex-col gap-2.5 rounded-xl p-3"
          data-testid="battle-settings-panel"
        >
          <div className="flex flex-col gap-1">
            <span className="font-display text-[10px] font-bold tracking-[0.2em] text-amber-200/80 uppercase">Animations</span>
            <div className="flex gap-1" role="group" aria-label="Animations">
              <Seg active={anim === 'full'} onClick={() => setAnimMode('full')} title="Full battle effects: card flights, lunges, motes, ambient embers">
                Full
              </Seg>
              <Seg active={anim === 'reduced'} onClick={() => setAnimMode('reduced')} title="Reduced: short fades only, no travelling effects or ambient motion">
                Reduced
              </Seg>
            </div>
            <span className="text-[10px] text-[#8a7f6c]">{hasAnimPref() ? 'Your choice is remembered.' : 'Following your system motion setting.'}</span>
          </div>
          <div className="divider-brass" />
          <VolumeRow
            label="Music"
            testId="music"
            muted={musicEngine.isMuted()}
            volume={musicEngine.getVolume()}
            onMute={() => {
              soundEngine.resume();
              musicEngine.setMuted(!musicEngine.isMuted());
            }}
            onVolume={(v) => {
              musicEngine.setVolume(v);
              if (v > 0 && musicEngine.isMuted()) musicEngine.setMuted(false);
            }}
          />
          <VolumeRow
            label="Effects"
            testId="sfx"
            muted={soundEngine.isMuted()}
            volume={soundEngine.getVolume()}
            onMute={() => {
              const next = !soundEngine.isMuted();
              soundEngine.setMuted(next);
              if (!next) {
                soundEngine.resume();
                soundEngine.play('uiClick');
              }
              rerender();
            }}
            onVolume={(v) => {
              soundEngine.setVolume(v);
              if (v > 0 && soundEngine.isMuted()) soundEngine.setMuted(false);
              rerender();
            }}
          />
        </div>
      )}
    </div>
  );
}
