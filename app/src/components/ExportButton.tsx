"use client";

import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Download, Loader2, FileText } from "lucide-react";

interface Props {
  targetRef: React.RefObject<HTMLElement | null>;
  filename?: string;
}

export default function ExportButton({ targetRef, filename = "trust-report" }: Props) {
  const [exporting, setExporting] = useState(false);

  const handleExport = useCallback(async () => {
    if (!targetRef.current || exporting) return;
    setExporting(true);

    try {
      const html2canvas = (await import("html2canvas-pro")).default;
      const { jsPDF } = await import("jspdf");

      const canvas = await html2canvas(targetRef.current, {
        backgroundColor: "#060608",
        scale: 2,
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL("image/png");
      const imgWidth = 210; // A4 width in mm
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      const pdf = new jsPDF("p", "mm", "a4");

      // Header branding
      pdf.setFillColor(6, 6, 8);
      pdf.rect(0, 0, 210, 297, "F");

      pdf.setFontSize(8);
      pdf.setTextColor(100, 100, 120);
      pdf.text("Address Trust Intelligence Report", 10, 8);
      pdf.text("Powered by Precisely Data Integrity Suite", 10, 12);
      pdf.text(new Date().toLocaleString(), 150, 8);

      // Add captured content
      let y = 16;
      const maxPageHeight = 280;
      if (imgHeight <= maxPageHeight) {
        pdf.addImage(imgData, "PNG", 0, y, imgWidth, imgHeight);
      } else {
        // Multi-page: split canvas
        let srcY = 0;
        const pageCanvasHeight = (maxPageHeight / imgWidth) * canvas.width;
        while (srcY < canvas.height) {
          if (srcY > 0) {
            pdf.addPage();
            y = 8;
          }
          const sliceHeight = Math.min(pageCanvasHeight, canvas.height - srcY);
          const sliceCanvas = document.createElement("canvas");
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceHeight;
          const sliceCtx = sliceCanvas.getContext("2d");
          if (sliceCtx) {
            sliceCtx.drawImage(canvas, 0, srcY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
            const sliceImg = sliceCanvas.toDataURL("image/png");
            const sliceImgH = (sliceHeight * imgWidth) / canvas.width;
            pdf.addImage(sliceImg, "PNG", 0, y, imgWidth, sliceImgH);
          }
          srcY += sliceHeight;
        }
      }

      pdf.save(`${filename}-${Date.now()}.pdf`);
    } catch (err) {
      console.error("PDF export failed:", err);
    } finally {
      setExporting(false);
    }
  }, [targetRef, filename, exporting]);

  return (
    <motion.button
      onClick={handleExport}
      disabled={exporting}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] text-white/40 text-xs hover:text-white/70 hover:border-white/20 transition-all disabled:opacity-30"
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      {exporting ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Download className="w-3.5 h-3.5" />
      )}
      <span>{exporting ? "Exporting..." : "Export PDF"}</span>
    </motion.button>
  );
}
