import { useRef, useState, type PointerEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from './ui';

const WIDTH = 400;
const HEIGHT = 150;

/** White paper and dark ink in every theme, because the image is saved and printed */
export default function ESignatureCanvas({ onConfirm, onReset, onDraw }: { onConfirm: (dataUrl: string) => void; onReset: () => void; onDraw?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [state, setState] = useState<'empty' | 'drawn' | 'confirmed'>('empty');

  // The canvas is stretched to the width of the dialog, so screen positions are scaled back
  const position = (e: PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - box.left) * (WIDTH / box.width), (e.clientY - box.top) * (HEIGHT / box.height)] as const;
  };

  const start = (e: PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext('2d')!;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    ctx.beginPath();
    ctx.moveTo(...position(e));
  };

  const draw = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext('2d')!;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineTo(...position(e));
    ctx.stroke();
    if (state === 'confirmed') onReset(); // a changed signature must be confirmed again
    if (state !== 'drawn') { setState('drawn'); onDraw?.(); }
  };

  const stop = () => { drawing.current = false; };

  const clear = () => {
    canvasRef.current?.getContext('2d')?.clearRect(0, 0, WIDTH, HEIGHT);
    setState('empty');
    onReset();
  };

  return (
    <div>
      <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} role="img" aria-label="Signature box. Sign with a mouse, pen or finger."
        className="w-full cursor-crosshair touch-none rounded-panel border border-border bg-white"
        onPointerDown={start} onPointerMove={draw} onPointerUp={stop} onPointerCancel={stop} />
      <div className="mt-2 flex items-center gap-2">
        <span role="status" className="mr-auto flex items-center gap-1.5 text-13 text-text-muted">
          {state === 'confirmed' ? <><CheckCircle2 aria-hidden className="size-4 text-success-dot" /> Signature confirmed</> : 'Sign inside the box'}
        </span>
        <Button size="sm" disabled={state === 'empty'} onClick={clear}>Clear</Button>
        <Button size="sm" disabled={state !== 'drawn'} onClick={() => { onConfirm(canvasRef.current!.toDataURL('image/png')); setState('confirmed'); }}>Confirm signature</Button>
      </div>
    </div>
  );
}
