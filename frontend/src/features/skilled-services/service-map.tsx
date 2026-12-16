"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  Map as LibreMap,
  Marker,
  GeoJSONSource,
  LngLat,
} from "maplibre-gl";
import type { ServiceRoute } from "@the-property-pillar/contracts";
import "maplibre-gl/dist/maplibre-gl.css";
import css from "./services.module.css";
import { participantMarkerOffsets } from "./marker-layout";
import { imageSource } from "@/lib/image-source";
type Pin = {
  latitude: number;
  longitude: number;
  accuracy?: number;
  source?: string;
};
const empty = { type: "FeatureCollection" as const, features: [] };
function circle(center: Pin | undefined, radius: number | undefined) {
  if (!center || !radius) return empty;
  const ring: number[][] = [];
  for (let i = 0; i <= 64; i++) {
    const angle = (i / 64) * Math.PI * 2;
    ring.push([
      center.longitude +
        (Math.cos(angle) * radius) /
          (111320 *
            Math.max(0.01, Math.cos((center.latitude * Math.PI) / 180))),
      center.latitude + (Math.sin(angle) * radius) / 111320,
    ]);
  }
  return {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "Polygon" as const, coordinates: [ring] },
  };
}
export function ServiceMap({
  point,
  destination,
  geometry,
  arrivalRadiusMeters,
  onSelect,
  editablePoint = false,
  styleUrl,
  workerPhoto,
  customerPhoto,
}: {
  point?: Pin;
  destination?: Pin;
  geometry?: ServiceRoute["geometry"];
  arrivalRadiusMeters?: number;
  onSelect?: (pin: Pin) => void;
  editablePoint?: boolean;
  styleUrl?: string;
  workerPhoto?: string | null;
  customerPhoto?: string | null;
}) {
  const element = useRef<HTMLDivElement>(null),
    map = useRef<LibreMap | null>(null),
    markers = useRef<{ worker?: Marker; destination?: Marker }>({}),
    pins = useRef({ point, destination, geometry }),
    photos = useRef({ workerPhoto, customerPhoto }),
    select = useRef(onSelect),
    layout = useRef<() => void>(() => {}),
    fitted = useRef(false),
    fittedBoth = useRef(false),
    fittedRoute = useRef(false),
    manuallyMoved = useRef(false);
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  pins.current = { point, destination, geometry };
  photos.current = { workerPhoto, customerPhoto };
  select.current = onSelect;
  useEffect(() => {
    let active = true,
      observer: ResizeObserver | undefined,
      timer: ReturnType<typeof setTimeout> | undefined;
    setReady(false);
    fitted.current = false;
    fittedBoth.current = false;
    fittedRoute.current = false;
    manuallyMoved.current = false;
    void import("maplibre-gl")
      .then((libre) => {
        if (!active || !element.current) return;
        libre.setWorkerUrl(
          "/maplibre-worker/" +
            encodeURIComponent(libre.getVersion()) +
            "/worker.mjs",
        );
        const m = new libre.Map({
          container: element.current,
          style:
            styleUrl ||
            process.env.NEXT_PUBLIC_MAP_STYLE_URL ||
            "https://tiles.openfreemap.org/styles/liberty",
          center: [78.96, 20.59],
          zoom: 4,
          attributionControl: false,
        });
        map.current = m;
        let gestureDragged = false;
        m.on("mousedown", () => {
          gestureDragged = false;
        });
        m.on("touchstart", () => {
          gestureDragged = false;
        });
        m.addControl(
          new libre.AttributionControl({
            compact: true,
          }),
        );
        m.addControl(
          new libre.NavigationControl({ showCompass: false }),
          "top-right",
        );
        m.addControl(new libre.FullscreenControl(), "top-right");
        if (select.current && !editablePoint) {
          const control = new libre.GeolocateControl({
            positionOptions: { enableHighAccuracy: true },
            trackUserLocation: false,
            showUserLocation: false,
          });
          control.on("geolocate", (event) =>
            select.current?.({
              latitude: event.coords.latitude,
              longitude: event.coords.longitude,
            }),
          );
          m.addControl(control, "top-right");
        }
        const createMarker = (label: string, color: string) => {
          const node = document.createElement("div");
          node.textContent = label;
          node.setAttribute(
            "aria-label",
            label === "D" ? "Customer location" : "Worker location",
          );
          node.style.cssText =
            "background:" +
            color +
            ";color:white;border:3px solid white;border-radius:50%;width:34px;height:34px;display:grid;place-items:center;font:bold 14px sans-serif;box-shadow:0 2px 8px #0003";
          const photo = imageSource(
            label === "D"
              ? photos.current.customerPhoto
              : photos.current.workerPhoto,
          );
          if (photo) {
            const avatar = document.createElement("img");
            avatar.src = photo;
            avatar.alt = label === "D" ? "Customer profile" : "Worker profile";
            avatar.style.cssText =
              "width:100%;height:100%;object-fit:cover;border-radius:50%";
            avatar.onerror = () =>
              avatar.replaceWith(document.createTextNode(label));
            node.textContent = "";
            node.append(avatar);
          }
          const tag = document.createElement("span");
          tag.dataset.participantLabel = "true";
          tag.textContent = label === "D" ? "Customer" : "Worker";
          tag.style.cssText =
            "position:absolute;left:34px;top:5px;white-space:nowrap;background:white;color:#173d49;font:600 11px system-ui;padding:4px 7px;border-radius:6px;box-shadow:0 1px 5px #0002";
          node.append(tag);
          const tether = document.createElement("span");
          tether.dataset.pinTether = "true";
          tether.style.cssText =
            "position:absolute;display:none;pointer-events:none;top:50%;left:50%;height:2px;transform-origin:left center;z-index:-1;background:" +
            color;
          node.append(tether);
          return new libre.Marker({ element: node });
        };
        const selectLocation = (position: LngLat) => {
          const { lat, lng } = position.wrap();
          if (editablePoint) markers.current.worker?.setLngLat([lng, lat]);
          select.current?.({ latitude: lat, longitude: lng });
        };
        markers.current = {
          worker: editablePoint
            ? new libre.Marker({
                draggable: Boolean(select.current),
                color: "#164759",
              })
            : createMarker("W", "#164759"),
          destination: createMarker("D", "#ad7620"),
        };
        let centeringParticipants = false;
        layout.current = () => {
          if (editablePoint) return;
          const { point, destination } = pins.current;
          const offsets = participantMarkerOffsets(
            point ? m.project([point.longitude, point.latitude]) : undefined,
            destination
              ? m.project([destination.longitude, destination.latitude])
              : undefined,
          );
          for (const [name, offset] of [
            ["worker", offsets.worker],
            ["destination", offsets.customer],
          ] as const) {
            const marker = markers.current[name];
            if (!marker) continue;
            marker.setOffset(offset);
            const node = marker.getElement(),
              tag = node.querySelector<HTMLElement>("[data-participant-label]"),
              tether = node.querySelector<HTMLElement>("[data-pin-tether]");
            node.dataset.separated = String(offsets.separated);
            if (tag) {
              tag.style.left = offset[0] < 0 ? "auto" : "34px";
              tag.style.right = offset[0] < 0 ? "34px" : "auto";
            }
            if (tether) {
              tether.style.display = offsets.separated ? "block" : "none";
              tether.style.width = Math.abs(offset[0]) + "px";
              tether.style.transform =
                offset[0] > 0 ? "rotate(180deg)" : "none";
            }
          }
          // Keep automatically followed, clustered icons fully inside the
          // viewport. Respect a user's deliberate pan/zoom afterwards.
          if (
            offsets.separated &&
            point &&
            destination &&
            !manuallyMoved.current &&
            !centeringParticipants &&
            m.isStyleLoaded()
          ) {
            const centre = {
              longitude: (point.longitude + destination.longitude) / 2,
              latitude: (point.latitude + destination.latitude) / 2,
            };
            const pixel = m.project([centre.longitude, centre.latitude]),
              width = m.getContainer().clientWidth,
              height = m.getContainer().clientHeight,
              margin = Math.min(105, width * 0.4);
            const coincident =
              Math.abs(point.latitude - destination.latitude) < 1e-7 &&
              Math.abs(point.longitude - destination.longitude) < 1e-7;
            if (
              (coincident &&
                Math.hypot(pixel.x - width / 2, pixel.y - height / 2) > 1) ||
              pixel.x < margin ||
              pixel.x > width - margin ||
              pixel.y < 55 ||
              pixel.y > height - 55
            ) {
              centeringParticipants = true;
              m.jumpTo({ center: [centre.longitude, centre.latitude] });
              centeringParticipants = false;
            }
          }
        };
        m.on("move", () => layout.current());
        if (editablePoint) {
          const marker = markers.current.worker!;
          marker.getElement().style.zIndex = "20";
          marker.on("dragend", () => selectLocation(marker.getLngLat()));
        }
        m.on("dragstart", () => {
          gestureDragged = true;
          manuallyMoved.current = true;
        });
        m.on("zoomstart", (event) => {
          if (event.originalEvent) manuallyMoved.current = true;
        });
        m.on(
          "click",
          (e) => !gestureDragged && select.current && selectLocation(e.lngLat),
        );
        // Style readiness permits overlays and pins before every remote tile/glyph arrives.
        m.on("style.load", () => {
          if (!active) return;
          m.addSource("service-route", { type: "geojson", data: empty });
          m.addLayer({
            id: "service-route-outline",
            type: "line",
            source: "service-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#ffffff",
              "line-width": 9,
              "line-opacity": 0.95,
            },
          });
          m.addLayer({
            id: "service-route-line",
            type: "line",
            source: "service-route",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: {
              "line-color": "#2674db",
              "line-width": 5,
              "line-opacity": 0.85,
            },
          });
          m.addSource("gps-accuracy", { type: "geojson", data: empty });
          m.addLayer({
            id: "gps-accuracy-fill",
            type: "fill",
            source: "gps-accuracy",
            paint: { "fill-color": "#126276", "fill-opacity": 0.12 },
          });
          m.addSource("service-arrival-zone", { type: "geojson", data: empty });
          m.addLayer({
            id: "service-arrival-fill",
            type: "fill",
            source: "service-arrival-zone",
            paint: { "fill-color": "#dca540", "fill-opacity": 0.12 },
          });
          m.addLayer({
            id: "service-arrival-outline",
            type: "line",
            source: "service-arrival-zone",
            paint: {
              "line-color": "#b48120",
              "line-width": 2,
              "line-dasharray": [3, 2],
            },
          });
          setReady(true);
          setError("");
        });
        m.on("error", () => {
          if (active)
            setError(
              "Map tiles are temporarily unavailable. Service details and location updates remain available.",
            );
        });
        m.on("idle", () => {
          if (active && m.isStyleLoaded() && m.areTilesLoaded()) {
            clearTimeout(timer);
            setError("");
          }
        });
        timer = setTimeout(() => {
          if (active && !m.areTilesLoaded())
            setError(
              "The map is taking longer to load. Check your connection.",
            );
        }, 15000);
        observer = new ResizeObserver(() => m.resize());
        observer.observe(element.current);
      })
      .catch(() => {
        if (active)
          setError("The interactive map could not start on this device.");
      });
    return () => {
      active = false;
      clearTimeout(timer);
      observer?.disconnect();
      markers.current.worker?.remove();
      markers.current.destination?.remove();
      map.current?.remove();
      map.current = null;
      layout.current = () => {};
    };
  }, [editablePoint, styleUrl]);
  const recenter = useCallback(() => {
    const m = map.current;
    if (!m) return;
    const point = pins.current.point;
    if (editablePoint && point) {
      m.jumpTo({ center: [point.longitude, point.latitude], zoom: 17 });
      return;
    }
    const values = [
      pins.current.point,
      pins.current.destination,
      ...(pins.current.geometry?.coordinates.map(([longitude, latitude]) => ({
        longitude,
        latitude,
      })) ?? []),
    ].filter((v): v is Pin => !!v);
    if (!values.length) return;
    let west = values[0]!.longitude,
      east = west,
      south = values[0]!.latitude,
      north = south;
    for (const p of values) {
      west = Math.min(west, p.longitude);
      east = Math.max(east, p.longitude);
      south = Math.min(south, p.latitude);
      north = Math.max(north, p.latitude);
    }
    m.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 50, maxZoom: 15, duration: 300 },
    );
  }, [editablePoint]);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    for (const [key, value] of [
      ["worker", point],
      ["destination", destination],
    ] as const) {
      const marker = markers.current[key];
      if (value && marker) {
        const previous = marker.getLngLat()?.wrap();
        if (
          editablePoint &&
          fitted.current &&
          key === "worker" &&
          (previous?.lat !== value.latitude || previous.lng !== value.longitude)
        )
          recenter();
        marker.setLngLat([value.longitude, value.latitude]);
        if (!editablePoint || !marker.getElement().isConnected) marker.addTo(m);
      } else marker?.remove();
    }
    (m.getSource("service-route") as GeoJSONSource | undefined)?.setData(
      geometry ? { type: "Feature", properties: {}, geometry } : empty,
    );
    (m.getSource("gps-accuracy") as GeoJSONSource | undefined)?.setData(
      circle(point, point?.source === "TEST" ? undefined : point?.accuracy),
    );
    (m.getSource("service-arrival-zone") as GeoJSONSource | undefined)?.setData(
      circle(destination, arrivalRadiusMeters),
    );
    if (!fitted.current && (point || destination)) {
      recenter();
      fitted.current = true;
      fittedBoth.current = Boolean(point && destination);
    } else if (point && destination && !fittedBoth.current) {
      if (!manuallyMoved.current) recenter();
      fittedBoth.current = true;
    }
    if (geometry && !fittedRoute.current) {
      if (!manuallyMoved.current) recenter();
      fittedRoute.current = true;
    }
    if (
      !editablePoint &&
      !manuallyMoved.current &&
      point &&
      !m.getBounds().contains([point.longitude, point.latitude])
    )
      recenter();
    layout.current();
  }, [
    ready,
    point,
    destination,
    geometry,
    editablePoint,
    recenter,
    arrivalRadiusMeters,
  ]);
  return (
    <div className={css.mapBox}>
      <div
        ref={element}
        className={css.map}
        data-worker-latitude={point?.latitude}
        data-worker-longitude={point?.longitude}
        data-destination-latitude={destination?.latitude}
        data-destination-longitude={destination?.longitude}
        aria-label={
          editablePoint
            ? onSelect
              ? "Adjust your work location pin"
              : "Selected work location pin"
            : onSelect
              ? "Select the service destination on the map"
              : "Live service tracking map"
        }
      />
      {!ready && !error && (
        <p className={css.small} role="status">
          Loading map…
        </p>
      )}
      {error && (
        <p role="status" className={css.notice}>
          {error}
        </p>
      )}
      {ready && (
        <button
          type="button"
          data-map-recenter
          className={css.recenter}
          onClick={recenter}
        >
          Recenter
        </button>
      )}
    </div>
  );
}
