"use client";

import { useEffect, useRef } from "react";

interface Props {
  lat: number;
  lng: number;
  address: string;
  score?: number;
  classification?: string;
}

export default function SingleAddressMap({ lat, lng, address, score, classification }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !mapRef.current) return;
    if (!lat && !lng) return;

    import("leaflet").then((L) => {
      delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
        iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
        shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
      });

      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      if (!mapRef.current) return;
      const map = L.map(mapRef.current).setView([lat, lng], 16);
      mapInstanceRef.current = map;

      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
        maxZoom: 19,
      }).addTo(map);

      const color = score != null ? (score <= 33 ? "#ef4444" : score <= 66 ? "#f59e0b" : "#22c55e") : "#3b82f6";

      const icon = L.divIcon({
        className: "custom-marker",
        html: `<div style="
          width: 22px; height: 22px;
          background: ${color};
          border: 3px solid white;
          border-radius: 50%;
          box-shadow: 0 0 20px ${color}80, 0 0 40px ${color}40;
          animation: pulse-ring 2s ease-out infinite;
        "></div>
        <style>
          @keyframes pulse-ring {
            0% { box-shadow: 0 0 20px ${color}80, 0 0 40px ${color}40; }
            50% { box-shadow: 0 0 30px ${color}a0, 0 0 60px ${color}60; }
            100% { box-shadow: 0 0 20px ${color}80, 0 0 40px ${color}40; }
          }
        </style>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });

      L.marker([lat, lng], { icon })
        .addTo(map)
        .bindPopup(`
          <div style="font-family: system-ui; font-size: 12px; min-width: 200px; padding: 4px 0;">
            ${classification ? `<b style="color: ${color}; font-size: 13px;">${classification}</b>` : ""}
            <div style="margin-top: 4px; color: #999;">${address}</div>
            ${score != null ? `<div style="margin-top: 6px; font-weight: 600;">Trust Score: <span style="color: ${color};">${score}/100</span></div>` : ""}
            <div style="margin-top: 4px; color: #888; font-size: 11px;">${lat.toFixed(6)}, ${lng.toFixed(6)}</div>
          </div>
        `)
        .openPopup();

      // Add a subtle circle radius
      L.circle([lat, lng], {
        radius: 100,
        color: color,
        fillColor: color,
        fillOpacity: 0.08,
        weight: 1,
        opacity: 0.3,
      }).addTo(map);
    });

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [lat, lng, address, score, classification]);

  if (!lat && !lng) return null;

  return (
    <div className="rounded-2xl overflow-hidden border border-white/10 shadow-2xl shadow-black/50">
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <div ref={mapRef} className="w-full h-[300px]" />
    </div>
  );
}
