/**
 * Dev-only (dev server or the e2e build): the Panel figure cards with N products in every
 * status (?n=0, 3 or 60), so e2e can check the cards keep one size whatever the data.
 */
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { PanelFigure } from '../../api/client';
import { FigureCards } from '../panel/FigureCards';

const SAMPLE = ['Croissant', 'Vaso de café para llevar con tapa', 'Harina de fuerza', 'Tomate', 'Aceite de oliva virgen extra'];

function figure(status: PanelFigure['status'], title: string, explanation: string, n: number): PanelFigure {
  const names = Array.from({ length: n }, (_, i) => `${SAMPLE[i % SAMPLE.length]} ${i + 1}`);
  return { status, title, count: n, names: names.slice(0, 3), more: Math.max(0, n - 3), explanation };
}

export default function PanelFigurasPage() {
  const [params] = useSearchParams();
  const n = Math.max(0, Number(params.get('n')) || 0);
  const [active, setActive] = useState<PanelFigure['status'] | null>(null);
  const figures = [
    figure('en_rotura', 'En rotura', 'Por debajo del mínimo.', n),
    figure('casi_minimo', 'Casi en el mínimo', 'Hasta un 20 % por encima del mínimo.', n),
    figure('encima_maximo', 'Por encima del máximo', 'Más de lo que cabe en tienda.', n),
  ];
  return (
    <main className="mx-auto max-w-6xl p-4">
      <FigureCards figures={figures} active={active} onToggle={(s) => setActive((c) => (c === s ? null : s))} />
    </main>
  );
}
