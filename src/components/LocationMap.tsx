"use client";

import type { Circle, Map as LeafletMap, Marker } from "leaflet";
import { Minus, Navigation, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type GeoPoint, readGeoPoint } from "../domain/geography";
import { Button } from "./ui";

export interface LocationMarker extends GeoPoint {
  id: string;
  label: string;
  tone?: "ambulance" | "sos" | "facility" | "stale";
}
type Leaflet = typeof import("leaflet");
interface MapRuntime {
  api: Leaflet;
  map: LeafletMap;
  markers: Map<
    string,
    { marker: Marker; control: HTMLButtonElement; circle?: Circle }
  >;
  centered: boolean;
  selected?: string;
}

const tileUrl =
  process.env.NEXT_PUBLIC_MAP_TILE_URL ??
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const attribution =
  process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ?? "© OpenStreetMap contributors";

export default function LocationMap({
  markers,
  title,
  selectedMarkerId,
  onMarkerSelect,
  className = "",
}: {
  markers: LocationMarker[];
  title: string;
  selectedMarkerId?: string;
  onMarkerSelect?: (id: string) => void;
  className?: string;
}) {
  const element = useRef<HTMLDivElement>(null);
  const runtime = useRef<MapRuntime | null>(null);
  const selection = useRef(onMarkerSelect);
  selection.current = onMarkerSelect;
  const [ready, setReady] = useState(false);
  const [tileStatus, setTileStatus] = useState<
    "loading" | "ready" | "error" | "unavailable"
  >("loading");
  useEffect(() => {
    let disposed = false;
    let resize: ResizeObserver | undefined;
    void import("leaflet")
      .then((api) => {
        if (disposed || !element.current) return;
        const map = api
          .map(element.current, {
            zoomControl: false,
            scrollWheelZoom: false,
            minZoom: 2,
            maxZoom: 19,
          })
          .setView([0, 0], 2);
        runtime.current = { api, map, markers: new Map(), centered: false };
        const tiles = api.tileLayer(tileUrl, { maxZoom: 19, attribution });
        tiles.on("loading", () => {
          if (!disposed) setTileStatus("loading");
        });
        tiles.on("tileload", () => {
          if (!disposed)
            setTileStatus((current) =>
              current === "error" ? current : "ready",
            );
        });
        tiles.on("tileerror", () => {
          if (!disposed) setTileStatus("error");
        });
        tiles.addTo(map);
        resize = new ResizeObserver(() => map.invalidateSize());
        resize.observe(element.current);
        setReady(true);
      })
      .catch(() => {
        if (!disposed) setTileStatus("unavailable");
      });
    return () => {
      disposed = true;
      resize?.disconnect();
      runtime.current?.map.remove();
      runtime.current = null;
    };
  }, []);

  useEffect(() => {
    const current = runtime.current;
    if (!ready || !current) return;
    const points = markers.filter((marker) => readGeoPoint(marker));
    const ids = new Set(points.map((point) => point.id));
    for (const [id, previous] of current.markers) {
      if (!ids.has(id)) {
        previous.marker.remove();
        previous.circle?.remove();
        current.markers.delete(id);
      }
    }
    for (const point of points) {
      let rendered = current.markers.get(point.id);
      if (!rendered) {
        const control = document.createElement("button");
        control.type = "button";
        control.addEventListener("click", () => {
          selection.current?.(point.id);
          const coordinates = current.markers.get(point.id)?.marker.getLatLng();
          if (coordinates) current.map.panTo(coordinates);
        });
        const marker = current.api
          .marker([point.latitude, point.longitude], {
            keyboard: false,
            icon: current.api.divIcon({
              html: control,
              className: "gps-marker-host",
              iconSize: [44, 44],
              iconAnchor: [22, 22],
            }),
          })
          .addTo(current.map);
        rendered = { marker, control };
        current.markers.set(point.id, rendered);
      }
      rendered.marker.setLatLng([point.latitude, point.longitude]);
      rendered.control.className = `gps-marker gps-marker-${point.tone ?? "ambulance"}`;
      rendered.control.textContent =
        point.tone === "sos" ? "SOS" : point.tone === "facility" ? "+" : "🚑";
      rendered.control.setAttribute("aria-label", point.label);
      rendered.control.setAttribute("data-latitude", String(point.latitude));
      rendered.control.setAttribute("data-longitude", String(point.longitude));
      rendered.control.setAttribute(
        "aria-pressed",
        String(point.id === selectedMarkerId),
      );
      const tooltip = document.createElement("span");
      tooltip.textContent = `${point.label} · ${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
      rendered.marker.unbindTooltip().bindTooltip(tooltip);
      if (point.accuracyMeters !== undefined && point.accuracyMeters >= 0) {
        if (!rendered.circle)
          rendered.circle = current.api
            .circle([point.latitude, point.longitude], {
              radius: point.accuracyMeters,
              color: point.tone === "sos" ? "#d62828" : "#1b998b",
              weight: 1,
              fillOpacity: 0.1,
              interactive: false,
            })
            .addTo(current.map);
        else
          rendered.circle
            .setLatLng([point.latitude, point.longitude])
            .setRadius(point.accuracyMeters);
      } else if (rendered.circle) {
        rendered.circle.remove();
        delete rendered.circle;
      }
    }
    const selected = points.find((point) => point.id === selectedMarkerId);
    if (selected) {
      if (current.selected !== selectedMarkerId || !current.centered)
        current.map.setView([selected.latitude, selected.longitude], 15);
      else
        current.map.panTo([selected.latitude, selected.longitude], {
          animate: false,
        });
      current.selected = selected.id;
      current.centered = true;
    } else if (!current.centered && points.length) {
      current.map.fitBounds(
        points.map(
          (point) => [point.latitude, point.longitude] as [number, number],
        ),
        { padding: [40, 40], maxZoom: 15 },
      );
      current.centered = true;
    }
  }, [markers, ready, selectedMarkerId]);

  function recenter() {
    const current = runtime.current;
    if (!current?.markers.size) return;
    current.map.fitBounds(
      [...current.markers.values()].map(({ marker }) => {
        const point = marker.getLatLng();
        return [point.lat, point.lng] as [number, number];
      }),
      { padding: [40, 40], maxZoom: 15 },
    );
  }
  return (
    <section className={`gps-map ${className}`} aria-label={title}>
      <div ref={element} className="gps-map-canvas" />
      <div className="gps-map-controls">
        <Button
          compact
          className="gps-map-control-button"
          variant="secondary"
          aria-label="Zoom in"
          disabled={!ready}
          onClick={() => runtime.current?.map.zoomIn()}
        >
          <Plus size={18} />
        </Button>
        <Button
          compact
          className="gps-map-control-button"
          variant="secondary"
          aria-label="Zoom out"
          disabled={!ready}
          onClick={() => runtime.current?.map.zoomOut()}
        >
          <Minus size={18} />
        </Button>
        <Button
          compact
          className="gps-map-control-button"
          variant="secondary"
          aria-label="Recenter GPS map"
          disabled={!ready}
          onClick={recenter}
        >
          <Navigation size={18} />
        </Button>
      </div>
      {tileStatus !== "ready" && (
        <p className="gps-map-status" role="status">
          {tileStatus === "loading"
            ? "Loading geographic map…"
            : "Map tiles unavailable. Received GPS coordinates and markers are still shown."}
        </p>
      )}
      <span className="gps-map-attribution">{attribution}</span>
    </section>
  );
}
