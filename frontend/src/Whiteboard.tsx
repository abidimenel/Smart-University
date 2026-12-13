import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";

const COLORS = ["#111827", "#1a237e", "#dc2626", "#059669"];

export default function Whiteboard({ spaceId }: { spaceId: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [color, setColor] = useState(COLORS[0]);

  const drawSegment = (x0: number, y0: number, x1: number, y1: number, stroke: string) => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };

  const clearLocal = () => {
    const c = canvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
  };

  useEffect(() => {
    clearLocal();
    const onBoard = (ev: Event) => {
      const d = (ev as CustomEvent).detail;
      if (d.space_id !== spaceId) return;
      if (d.event === "draw") drawSegment(d.x0, d.y0, d.x1, d.y1, d.color);
      if (d.event === "clear_board") clearLocal();
    };
    window.addEventListener("ws-board", onBoard);
    return () => window.removeEventListener("ws-board", onBoard);
  }, [spaceId]);

  const pos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * e.currentTarget.width,
      y: ((e.clientY - r.top) / r.height) * e.currentTarget.height,
    };
  };

  const onMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    const p = pos(e);
    drawSegment(last.current.x, last.current.y, p.x, p.y, color);
    window.dispatchEvent(
      new CustomEvent("ws-send", {
        detail: { event: "draw", space_id: spaceId, x0: last.current.x, y0: last.current.y, x1: p.x, y1: p.y, color },
      })
    );
    last.current = p;
  };

  const clearAll = () => {
    clearLocal();
    window.dispatchEvent(new CustomEvent("ws-send", { detail: { event: "clear_board", space_id: spaceId } }));
  };

  return (
    <div className="border-b border-neutral-200 bg-white p-2 space-y-2">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-neutral-600 mr-1">Tableau blanc :</span>
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`w-5 h-5 rounded-full cursor-pointer border-2 ${color === c ? "border-amber-400 scale-110" : "border-transparent"}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={clearAll}
          className="flex items-center gap-1 px-2 py-1 text-xs border border-neutral-300 rounded hover:bg-neutral-100 cursor-pointer"
        >
          <Eraser className="w-3.5 h-3.5" /> Effacer
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={800}
        height={260}
        onMouseDown={(e) => {
          drawing.current = true;
          last.current = pos(e);
        }}
        onMouseUp={() => {
          drawing.current = false;
          last.current = null;
        }}
        onMouseLeave={() => {
          drawing.current = false;
          last.current = null;
        }}
        onMouseMove={onMove}
        className="w-full h-48 border border-neutral-200 rounded bg-white cursor-crosshair"
      />
    </div>
  );
}
