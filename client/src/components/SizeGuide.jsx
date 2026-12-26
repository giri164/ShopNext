/**
 * Size chart dialog for clothing and shoes.
 */
import { useEffect, useRef } from "react";
import { Ruler, X } from "lucide-react";

const TABLES = {
  Apparel: {
    title: "Clothing size guide",
    note: "Measurements are body measurements in inches. If you are between sizes, choose the larger one.",
    head: ["Size", "Chest", "Waist", "Hip"],
    rows: [
      ["XS", "32–34", "26–28", "34–36"],
      ["S", "35–37", "29–31", "37–39"],
      ["M", "38–40", "32–34", "40–42"],
      ["L", "41–43", "35–37", "43–45"],
      ["XL", "44–46", "38–40", "46–48"],
      ["XXL", "47–49", "41–43", "49–51"],
    ],
  },
  Shoes: {
    title: "Footwear size guide",
    note: "Measure your foot from heel to longest toe. If you are between sizes, go one size up.",
    head: ["UK / India", "US (men)", "EU", "Foot length (cm)"],
    rows: [
      ["6", "7", "40", "24.5"],
      ["7", "8", "41", "25.4"],
      ["8", "9", "42", "26.2"],
      ["9", "10", "43", "27.1"],
      ["10", "11", "44", "27.9"],
      ["11", "12", "45", "28.8"],
    ],
  },
};

export default function SizeGuide({ category }) {
  const ref = useRef(null);
  const table = TABLES[category];
  useEffect(() => {
    const dialog = ref.current;
    return () => dialog?.open && dialog.close();
  }, []);
  if (!table) return null;
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className="mt-4 inline-flex items-center gap-2 text-sm font-extrabold text-primary hover:underline">
        <Ruler size={16} /> Size guide
      </button>
      <dialog ref={ref} className="m-auto w-[min(92vw,480px)] rounded-3xl p-0 backdrop:bg-black/40" onClick={(e) => e.target === ref.current && ref.current.close()}>
        <div className="p-6">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-lg font-black text-secondary">{table.title}</h2>
            <button type="button" onClick={() => ref.current.close()} aria-label="Close size guide" className="rounded-xl p-1.5 text-muted hover:bg-violet-50"><X size={18} /></button>
          </div>
          <p className="mt-2 text-sm text-muted">{table.note}</p>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-violet-100">
            <table className="w-full text-center text-sm">
              <thead className="bg-violet-50 text-xs uppercase tracking-wide text-primary">
                <tr>{table.head.map((cell) => <th key={cell} className="px-3 py-2.5 font-extrabold">{cell}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-violet-50 font-semibold text-secondary">
                {table.rows.map((row) => (
                  <tr key={row[0]}>{row.map((cell, index) => <td key={cell + index} className={`px-3 py-2.5 ${index === 0 ? "font-black text-primary" : ""}`}>{cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </dialog>
    </>
  );
}
