import { useEffect, useRef } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';

Chart.register(
  BarController,
  BarElement,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler
);

interface ChartDataset {
  label: string;
  data: number[];
  color: string;
}

interface ChartCanvasProps {
  type: 'bar' | 'line';
  labels: string[];
  datasets: ChartDataset[];
  height?: number;
}

export function ChartCanvas({ type, labels, datasets, height = 240 }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    chartRef.current = new Chart(canvas, {
      type,
      data: {
        labels,
        datasets: datasets.map((ds) => ({
          label: ds.label,
          data: ds.data,
          backgroundColor: type === 'line' ? `${ds.color}22` : ds.color,
          borderColor: ds.color,
          borderWidth: type === 'line' ? 2 : 0,
          borderRadius: type === 'bar' ? 4 : 0,
          fill: type === 'line',
          tension: 0.25,
          pointRadius: type === 'line' ? 3 : 0,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 180 },
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              usePointStyle: true,
              font: { family: '"Public Sans", sans-serif', size: 12 },
              color: '#475569',
            },
          },
          tooltip: {
            backgroundColor: '#0F172A',
            titleFont: { family: '"Plus Jakarta Sans", sans-serif', size: 12 },
            bodyFont: { family: '"JetBrains Mono", monospace', size: 12 },
            padding: 10,
            cornerRadius: 6,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              font: { family: '"JetBrains Mono", monospace', size: 11 },
              color: '#64748B',
            },
          },
          y: {
            beginAtZero: true,
            grid: { color: '#F1F5F9' },
            ticks: {
              precision: 0,
              font: { family: '"JetBrains Mono", monospace', size: 11 },
              color: '#64748B',
            },
          },
        },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [type, labels, datasets]);

  return (
    <div style={{ height: `${height}px` }} className="relative w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}
