import {
  useImperativeHandle,
  useRef,
  type PointerEvent,
  type Ref,
} from "react";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { useApplicationText } from "./application-copy";

export type SignatureHandle = {
  clear: () => void;
  read: () => Promise<Blob | null>;
};

type PenEvent = PointerEvent<HTMLCanvasElement>;

function position(event: PenEvent) {
  const canvas = event.currentTarget;
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

export function ApplicationSignature({
  ref,
  disabled,
}: {
  ref: Ref<SignatureHandle>;
  disabled: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const distance = useRef(0);
  const t = useApplicationText();
  function clear() {
    const el = canvas.current;
    if (el) el.getContext("2d")?.clearRect(0, 0, el.width, el.height);
    last.current = null;
    distance.current = 0;
  }
  useImperativeHandle(
    ref,
    () => ({
      clear,
      read() {
        const el = canvas.current;
        if (!el || distance.current < 24) return Promise.resolve(null);
        return new Promise<Blob | null>((resolve) =>
          el.toBlob(resolve, "image/png"),
        );
      },
    }),
    [],
  );
  function start(event: PenEvent) {
    if (disabled || !event.isPrimary || event.button !== 0) return;
    const el = event.currentTarget;
    el.setPointerCapture(event.pointerId);
    const ctx = el.getContext("2d");
    if (!ctx) return;
    // 为下载的原件固定纸张与墨色，深色主题中也保持可辨。
    if (!distance.current) {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, el.width, el.height);
    }
    ctx.strokeStyle = "black";
    ctx.lineCap = "round";
    ctx.lineWidth = 4;
    last.current = position(event);
  }
  function draw(event: PenEvent) {
    if (
      disabled ||
      !event.isPrimary ||
      !last.current ||
      !event.currentTarget.hasPointerCapture(event.pointerId)
    )
      return;
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    const { x, y } = position(event);
    const from = last.current;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    distance.current += Math.hypot(x - from.x, y - from.y);
    last.current = { x, y };
  }
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-content-strong">
          {t("signature")}
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          onClick={clear}
          disabled={disabled}
        >
          {t("clear")}
        </Button>
      </div>
      <p className="text-xs leading-5 text-content-muted">{t("sign")}</p>
      <canvas
        ref={canvas}
        width={960}
        height={280}
        aria-label={t("signature")}
        className="min-h-28 w-full touch-none cursor-crosshair rounded-record-card border border-control-border bg-surface-interactive"
        onPointerDown={start}
        onPointerMove={draw}
        onLostPointerCapture={() => {
          last.current = null;
        }}
      />
    </div>
  );
}

export function AgreementText({
  text,
  version,
}: {
  text: string;
  version: string;
}) {
  const t = useApplicationText();
  const body = useRef<HTMLDivElement>(null);
  const paragraphs = text.split("\n\n");
  // 目录和正文中均有相同的分部标题，定位到正文所在的最后一处。
  const partD = paragraphs.findLastIndex((line) => line.startsWith("PART D —"));
  const systemNotes = paragraphs.findLastIndex((line) =>
    line.startsWith("PT5 System —"),
  );
  function jump(index: number) {
    const el = body.current;
    const target = el?.children.item(index);
    if (el && target && el.parentElement)
      el.parentElement.scrollTop =
        target.getBoundingClientRect().top - el.getBoundingClientRect().top;
  }
  return (
    <div className="grid min-w-0 gap-2">
      <h3 className="text-sm font-semibold text-content-strong">
        {t("agreement")} {version}
      </h3>
      <div className="flex flex-wrap gap-1">
        {(
          [
            ["start", 0],
            ["personal", partD],
            ["notes", systemNotes],
          ] as const
        ).map(([label, index]) =>
          index < 0 ? null : (
            <Button
              key={label}
              type="button"
              variant="link"
              size="compact"
              onClick={() => jump(index)}
            >
              {t(label)}
            </Button>
          ),
        )}
      </div>
      <Surface
        variant="inset"
        padding="compact"
        lang="en"
        role="region"
        tabIndex={0}
        aria-label={t("agreement")}
        className="max-h-72 overflow-y-auto text-sm leading-6 wrap-anywhere text-content-strong"
      >
        <div ref={body} className="space-y-3">
          {paragraphs.map((paragraph, index) => (
            <p
              key={index}
              className={
                index < 2 || /^(PART |ANNEX |PT5 System —)/.test(paragraph)
                  ? "font-semibold"
                  : "whitespace-pre-wrap"
              }
            >
              {paragraph}
            </p>
          ))}
        </div>
      </Surface>
    </div>
  );
}
