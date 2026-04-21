"use client";

import { useEffect, useRef, useCallback } from "react";
import createGlobe from "cobe";

interface GlobeProps {
  focusLat?: number;
  focusLng?: number;
  markers?: { lat: number; lng: number; color: [number, number, number] }[];
  size?: number;
}

export default function Globe({ focusLat, focusLng, markers = [], size = 600 }: GlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerInteracting = useRef<number | null>(null);
  const pointerInteractionMovement = useRef(0);
  const phiRef = useRef(0);
  const thetaRef = useRef(0.3);
  const focusRef = useRef<{ lat: number; lng: number } | null>(null);
  const widthRef = useRef(0);

  // Update focus target
  useEffect(() => {
    if (focusLat !== undefined && focusLng !== undefined && (focusLat !== 0 || focusLng !== 0)) {
      focusRef.current = { lat: focusLat, lng: focusLng };
    } else {
      focusRef.current = null;
    }
  }, [focusLat, focusLng]);

  const onResize = useCallback(() => {
    if (canvasRef.current) {
      widthRef.current = canvasRef.current.offsetWidth;
    }
  }, []);

  useEffect(() => {
    window.addEventListener("resize", onResize);
    onResize();

    const globe = createGlobe(canvasRef.current!, {
      devicePixelRatio: 2,
      width: size * 2,
      height: size * 2,
      phi: 0,
      theta: 0.3,
      dark: 1,
      diffuse: 1.2,
      mapSamples: 16000,
      mapBrightness: 6,
      baseColor: [0.3, 0.3, 0.35],
      markerColor: [1, 0.3, 0.3],
      glowColor: [0.15, 0.4, 1],
      markers: markers.length > 0
        ? markers.map((m) => ({
            location: [m.lat, m.lng] as [number, number],
            size: 0.08,
          }))
        : [
            // Default ambient markers for visual appeal
            { location: [40.7128, -74.006], size: 0.04 },
            { location: [51.5074, -0.1278], size: 0.04 },
            { location: [35.6762, 139.6503], size: 0.04 },
            { location: [48.8566, 2.3522], size: 0.04 },
            { location: [-33.8688, 151.2093], size: 0.04 },
            { location: [55.7558, 37.6173], size: 0.04 },
            { location: [19.4326, -99.1332], size: 0.04 },
            { location: [1.3521, 103.8198], size: 0.04 },
          ],
    });

    // Animation loop
    let frameId: number;
    const animate = () => {
      if (focusRef.current) {
        const targetPhi = (Math.PI / 180) * (-(focusRef.current.lng) + 90);
        const targetTheta = (Math.PI / 180) * (focusRef.current.lat);
        phiRef.current += (targetPhi - phiRef.current) * 0.03;
        thetaRef.current += (targetTheta - thetaRef.current) * 0.03;
      } else {
        if (!pointerInteracting.current) {
          phiRef.current += 0.003;
        }
      }

      globe.update({
        phi: phiRef.current + pointerInteractionMovement.current,
        theta: thetaRef.current,
        width: size * 2,
        height: size * 2,
      });

      frameId = requestAnimationFrame(animate);
    };
    frameId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(frameId);
      globe.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, markers.length]);

  return (
    <div className="relative flex items-center justify-center">
      {/* Glow behind globe */}
      <div
        className="absolute rounded-full blur-[100px] opacity-50"
        style={{
          width: size * 0.9,
          height: size * 0.9,
          background: "radial-gradient(circle, rgba(59,130,246,0.35) 0%, rgba(139,92,246,0.15) 40%, transparent 70%)",
        }}
      />
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size, maxWidth: "100%", aspectRatio: "1" }}
        onPointerDown={(e) => {
          pointerInteracting.current = e.clientX - pointerInteractionMovement.current;
          canvasRef.current!.style.cursor = "grabbing";
        }}
        onPointerUp={() => {
          pointerInteracting.current = null;
          canvasRef.current!.style.cursor = "grab";
        }}
        onPointerOut={() => {
          pointerInteracting.current = null;
          canvasRef.current!.style.cursor = "grab";
        }}
        onMouseMove={(e) => {
          if (pointerInteracting.current !== null) {
            const delta = e.clientX - pointerInteracting.current;
            pointerInteractionMovement.current = delta / 200;
          }
        }}
        onTouchMove={(e) => {
          if (pointerInteracting.current !== null && e.touches[0]) {
            const delta = e.touches[0].clientX - pointerInteracting.current;
            pointerInteractionMovement.current = delta / 200;
          }
        }}
        className="cursor-grab"
      />
    </div>
  );
}
