import type { ReactNode } from "react";

export type InlineAction = {
  label: string;
  scene?: string;
  tone?: "accent" | "danger";
  disabled?: boolean;
  onClick?: () => void;
};

function timeLabel(nowIso: string) {
  return new Date(nowIso).toISOString().slice(11, 16);
}

export function InlineKeyboard({
  actions,
  onNavigate,
}: {
  actions: InlineAction[];
  onNavigate: (scene: string, label: string) => void;
}) {
  return (
    <div className="tg-inline-keyboard">
      {actions.map((action) => (
        <button
          key={action.label}
          className={action.tone ? `tone-${action.tone}` : ""}
          disabled={action.disabled}
          onClick={() => {
            if (action.disabled) return;
            if (action.onClick) {
              action.onClick();
            } else if (action.scene) {
              onNavigate(action.scene, action.label);
            }
          }}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

export function BotMessage({
  children,
  actions,
  nowIso,
  onNavigate,
}: {
  children: ReactNode;
  actions?: InlineAction[];
  nowIso: string;
  onNavigate: (scene: string, label: string) => void;
}) {
  return (
    <div className="tg-message-group">
      <article className="tg-bubble tg-bot-bubble">
        <div className="tg-message-copy">{children}</div>
        <time>{timeLabel(nowIso)}</time>
      </article>
      {actions && (
        <InlineKeyboard actions={actions} onNavigate={onNavigate} />
      )}
    </div>
  );
}
