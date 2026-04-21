"use client";

import { useEffect, useRef } from "react";
import type { BatchAddress } from "@/lib/types";

interface Props {
  addresses: BatchAddress[];
  onSelectAddress?: (id: string) => void;
  selectedId?: string | null;
}

// We use vanilla Leaflet to avoid SSR issues with react-leaflet
export default function BatchMap({ addresses, onSelectAddress, selectedId }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.Marker[]>([]);

  useEffect(() => {
    if (typeof window === "undefined" || !mapRef.current) return;

    // Dynamic import Leaflet (client only)
    import("leaflet").then((L) => {
      // Fix default icon paths
      delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      if (!mapInstanceRef.current && mapRef.current) {
        mapInstanceRef.current = L.map(mapRef.current).setView([39.8283, -98.5795], 4);
        L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
          maxZoom: 19,
        }).addTo(mapInstanceRef.current);
      }

      const map = mapInstanceRef.current!;

      // Clear old markers
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];

      const validAddresses = addresses.filter((a) => a.lat && a.lng);
      if (validAddresses.length === 0) return;

      validAddresses.forEach((addr) => {
        const score = addr.report?.score ?? 50;
        const color = score <= 33 ? "#ef4444" : score <= 66 ? "#f59e0b" : "#22c55e";
        const pulseColor = score <= 33 ? "red" : score <= 66 ? "amber" : "green";
        const isSelected = addr.id === selectedId;

        const icon = L.divIcon({
          className: "custom-marker",
          html: `<div style="
            width: ${isSelected ? "20px" : "14px"};
            height: ${isSelected ? "20px" : "14px"};
            background: ${color};
            border: 2px solid white;
            border-radius: 50%;
            box-shadow: 0 0 ${isSelected ? "16px" : "8px"} ${color}80;
            transition: all 0.3s;
          " class="marker-pulse-${pulseColor}"></div>`,
          iconSize: [isSelected ? 20 : 14, isSelected ? 20 : 14],
          iconAnchor: [isSelected ? 10 : 7, isSelected ? 10 : 7],
        });

        const marker = L.marker([addr.lat!, addr.lng!], { icon })
          .addTo(map)
          .bindPopup(`
            <div style="font-family: system-ui; font-size: 12px; min-width: 200px;">
              <b style="color: ${color};">${addr.report?.classification ?? "Analyzing..."}</b>
              <div style="margin-top: 4px; color: #666;">${addr.address}</div>
              ${addr.report ? `<div style="margin-top: 4px;">Score: <b>${addr.report.score}/100</b></div>` : ""}
            </div>
          `);

        marker.on("click", () => onSelectAddress?.(addr.id));
        markersRef.current.push(marker);
      });

      // Fit bounds
      const bounds = L.latLngBounds(validAddresses.map((a) => [a.lat!, a.lng!]));
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    });
  }, [addresses, selectedId, onSelectAddress]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  return (
    <div className="rounded-2xl overflow-hidden border border-white/10 shadow-2xl shadow-black/50">
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <div ref={mapRef} className="w-full h-[500px]" />
    </div>
  );
}
