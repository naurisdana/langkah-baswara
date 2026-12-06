import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { BALI_CENTER, photoSrc } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sentenceCase } from '../lib/text.js';
import { BALI_MIN_ZOOM, BALI_NE, BALI_SW, categoryGroup, photoForPlace } from '../data/destinations.js';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({ iconRetinaUrl: markerIcon2x, iconUrl: markerIcon, shadowUrl: markerShadow });

const BASEMAPS = {
  street: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }],
  satellite: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19 }],
};
const PIN_ICON = {
  alam: 'bi-tree-fill',
  budaya: 'bi-bank2',
  rekreasi: 'bi-camera-fill',
  umum: 'bi-geo-alt-fill',
};

function pinIcon(cat, active) {
  const icon = PIN_ICON[cat] || PIN_ICON.umum;
  return L.divIcon({
    className: 'lb-pin-wrap',
    html: `<span class="lb-pin cat-${cat || 'umum'}${active ? ' is-selected' : ''}"><i class="bi ${icon}"></i></span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 30],
  });
}

function samePlace(a, b) {
  if (!a || !b) return false;
  if (a.id != null && b.id != null) return String(a.id) === String(b.id);
  return a.nama === b.nama && Number(a.lat) === Number(b.lat) && Number(a.lng) === Number(b.lng);
}

function PlacePhoto({
  place,
  score,
  inWishlist = false,
  visited = false,
  onToggleWishlist = null,
  onToggleVisited = null,
}) {
  const { t } = useI18n();
  const remote = typeof place.foto === 'string' ? place.foto.trim() : '';
  const local = photoForPlace(place) || [];
  const files = remote ? [remote, ...local] : local;
  const [idx, setIdx] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const cat = categoryGroup(place.kategori);
  const icon = PIN_ICON[cat] || PIN_ICON.umum;
  const waiting = Boolean(place.detailLoading && !remote);
  const failed = !files.length || idx >= files.length;

  useEffect(() => {
    setIdx(0);
    setLoaded(false);
  }, [place?.id, place?.nama]);

  return (
    <div className="ex-photo">
      {waiting || failed ? (
        <div className={`ex-photo-ph cat-${cat}`} role="img" aria-label={t('card.photo', { name: place.nama })}>
          <i className={`bi ${icon}`}></i>
        </div>
      ) : (
        <>
          {!loaded ? (
            <div className={`ex-photo-ph cat-${cat}`} style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
              <i className={`bi ${icon}`}></i>
            </div>
          ) : null}
          <img
            key={files[idx]}
            src={photoSrc(files[idx])}
            alt={place.nama}
            referrerPolicy="no-referrer"
            style={{ opacity: loaded ? 1 : 0 }}
            onLoad={() => setLoaded(true)}
            onError={() => { setLoaded(false); setIdx((i) => i + 1); }}
          />
        </>
      )}
      {onToggleVisited ? (
        <button
          type="button"
          className={`landing-card-visit${visited ? ' is-on' : ''}`}
          aria-pressed={visited ? 'true' : 'false'}
          title={visited ? t('card.visitOn') : t('card.visit')}
          onClick={(e) => { e.stopPropagation(); onToggleVisited(); }}
        >
          <i className={`bi ${visited ? 'bi-check-circle-fill' : 'bi-circle'}`} aria-hidden="true"></i>
          <span>{t('card.visit')}</span>
        </button>
      ) : null}
      {onToggleWishlist ? (
        <button
          type="button"
          className={`landing-card-save${inWishlist ? ' is-on' : ''}`}
          aria-pressed={inWishlist ? 'true' : 'false'}
          title={inWishlist ? t('card.wishOn') : t('card.wish')}
          aria-label={inWishlist ? t('card.wishOn') : t('card.wish')}
          onClick={(e) => { e.stopPropagation(); onToggleWishlist(); }}
        >
          <i className={`bi ${inWishlist ? 'bi-bookmark-fill' : 'bi-bookmark'}`} aria-hidden="true"></i>
        </button>
      ) : null}
      {score != null ? (
        <span className="ex-rating"><i className="bi bi-star-fill"></i> {score.toFixed(1)}</span>
      ) : null}
    </div>
  );
}

function placeBlurb(p) {
  const kind = p.preferensi || (p.kategori ? `wisata ${String(p.kategori).toLowerCase()}` : 'destinasi wisata');
  const where = p.kabupaten ? ` di ${p.kabupaten}` : ' di Bali';
  return `${p.nama} termasuk ${kind}${where}.`;
}

function reviewsOf(place) {
  const raw = place && place.ulasan;
  const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? [raw] : []);
  return list.filter((u) => u && typeof u.komentar === 'string' && u.komentar.trim());
}

const USER_ICON = L.divIcon({
  className: 'lb-pin-wrap',
  html: '<span class="lb-pin is-origin"><i class="bi bi-geo-alt-fill"></i></span>',
  iconSize: [32, 32],
  iconAnchor: [16, 30],
});

export default function MapSection({
  places,
  error,
  query,
  focus,
  origin = null,
  locMode = null,
  radiusOn = false,
  radiusKm = 10,
  routeStops = [],
  flyToken = 0,
  onOriginChange,
  onClearRoute,
  selected = null,
  onSelectPlace,
  user = null,
  saved = null,
  onToggleSaved,
  onNeedLogin,
  children,
}) {
  const { t } = useI18n();
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const markersRef = useRef(null);
  const userRef = useRef(null);
  const circleRef = useRef(null);
  const routeRef = useRef(null);
  const onOriginRef = useRef(onOriginChange);
  const onSelectRef = useRef(onSelectPlace);
  const originRef = useRef(origin);
  const locModeRef = useRef(locMode);
  const [basemap, setBasemap] = useState('street');
  const [sideOpen, setSideOpen] = useState(true);
  const [routeCompact, setRouteCompact] = useState(false);
  const sideSig = `${routeStops.map((p) => p.id ?? p.nama).join(',')}|${selected?.id ?? selected?.nama ?? ''}`;
  const prevSide = useRef(sideSig);

  onOriginRef.current = onOriginChange;
  onSelectRef.current = onSelectPlace;

  useEffect(() => {
    if (prevSide.current === sideSig) return;
    prevSide.current = sideSig;
    if (routeStops.length || selected) setSideOpen(true);
    setRouteCompact(Boolean(selected) && routeStops.length > 0);
  }, [sideSig, routeStops.length, selected]);
  originRef.current = origin;
  locModeRef.current = locMode;

  useEffect(() => {
    if (!mapEl.current || mapRef.current) return undefined;
    const map = L.map(mapEl.current, {
      center: BALI_CENTER,
      zoom: 10,
      minZoom: BALI_MIN_ZOOM,
      maxBounds: L.latLngBounds(BALI_SW, BALI_NE),
      maxBoundsViscosity: 1,
      zoomControl: false,
    });
    mapRef.current = map;
    markersRef.current = L.layerGroup().addTo(map);
    map.on('click', (e) => {
      if (locModeRef.current !== 'pin' || !onOriginRef.current) return;
      map.getContainer().classList.remove('is-picking');
      map.getContainer().style.cursor = 'grab';
      onOriginRef.current([e.latlng.lat, e.latlng.lng]);
    });
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(mapEl.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      markersRef.current = null;
      userRef.current = null;
      circleRef.current = null;
      routeRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (layerRef.current) map.removeLayer(layerRef.current);
    const [url, opts] = BASEMAPS[basemap];
    layerRef.current = L.tileLayer(url, opts).addTo(map);
  }, [basemap]);

  const shown = useMemo(() => {
    const q = (query || '').toLowerCase();
    return q ? places.filter((p) => String(p.nama || '').toLowerCase().includes(q)) : places;
  }, [places, query]);

  useEffect(() => {
    if (!markersRef.current) return;
    markersRef.current.clearLayers();
    shown.forEach((p) => {
      const group = ['alam', 'budaya', 'rekreasi', 'umum'].includes(p.group)
        ? p.group
        : categoryGroup(p.kategori);
      const marker = L.marker([p.lat, p.lng], { icon: pinIcon(group, samePlace(selected, p)) }).addTo(markersRef.current);
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (locMode === 'pin') {
          const map = mapRef.current;
          if (map) {
            map.getContainer().classList.remove('is-picking');
            map.getContainer().style.cursor = 'grab';
          }
          if (onOriginRef.current) onOriginRef.current([e.latlng.lat, e.latlng.lng]);
          return;
        }
        if (onSelectRef.current) onSelectRef.current(p);
      });
    });
  }, [shown, locMode, selected]);

  useEffect(() => {
    if (!focus || !mapRef.current) return;
    const key = String(focus.match || focus.key || '').toLowerCase();
    const hit = places.find((p) => p.nama.toLowerCase() === key) || places.find((p) => p.nama.toLowerCase().includes(key));
    const target = hit ? [hit.lat, hit.lng] : focus.coords;
    if (target) mapRef.current.setView(target, 15);
  }, [focus, places]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    if (!origin) {
      if (userRef.current) {
        map.removeLayer(userRef.current);
        userRef.current = null;
      }
      return undefined;
    }
    if (!userRef.current) {
      userRef.current = L.marker(origin, {
        icon: USER_ICON,
        draggable: true,
        zIndexOffset: 1200,
        autoPan: true,
      }).addTo(map);
      userRef.current.on('dragend', () => {
        const ll = userRef.current.getLatLng();
        if (onOriginRef.current) onOriginRef.current([ll.lat, ll.lng], true);
      });
    } else {
      const cur = userRef.current.getLatLng();
      if (Math.abs(cur.lat - origin[0]) > 1e-6 || Math.abs(cur.lng - origin[1]) > 1e-6) {
        userRef.current.setLatLng(origin);
      }
    }
    if (userRef.current.dragging) userRef.current.dragging.enable();
    userRef.current.setZIndexOffset(1200);
    return undefined;
  }, [origin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const el = map.getContainer();
    const picking = locMode === 'pin';
    el.classList.toggle('is-picking', picking);
    el.style.cursor = picking ? 'crosshair' : 'grab';
  }, [locMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selected || !Number.isFinite(Number(selected.lat))) return;
    const zoom = Math.max(map.getZoom(), 13);
    map.setView([selected.lat, selected.lng], zoom);
    const shell = map.getContainer().closest('.explore-shell');
    const wide = window.matchMedia('(min-width: 992px)').matches;
    if (shell && wide) {
      const leftW = shell.querySelector('.ex-panel')?.offsetWidth || 0;
      const rightW = shell.querySelector('.ex-side')?.offsetWidth || 0;
      map.panBy([-(leftW - rightW) / 2, 0], { animate: false });
    }
  }, [selected]);

  useEffect(() => {
    const map = mapRef.current;
    const ll = originRef.current;
    if (!map || !flyToken || !ll) return;
    const zoom = Math.min(14, Math.max(map.getZoom(), 12));
    map.setView(ll, zoom);
    const panel = map.getContainer().parentElement && map.getContainer().parentElement.parentElement
      ? map.getContainer().parentElement.parentElement.querySelector('.ex-panel')
      : null;
    const wide = window.matchMedia('(min-width: 992px)').matches;
    if (panel && wide) map.panBy([-(panel.offsetWidth / 2), 0], { animate: false });
  }, [flyToken]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (circleRef.current) {
      map.removeLayer(circleRef.current);
      circleRef.current = null;
    }
    if (radiusOn && origin) {
      circleRef.current = L.circle(origin, {
        radius: Number(radiusKm) * 1000,
        color: '#458132',
        weight: 2,
        fillColor: '#9ad872',
        fillOpacity: 0.22,
        interactive: false,
      }).addTo(map);
    }
  }, [radiusOn, radiusKm, origin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (routeRef.current) {
      map.removeLayer(routeRef.current);
      routeRef.current = null;
    }
    if (origin && routeStops.length) {
      const latlngs = [origin, ...routeStops.map((p) => [p.lat, p.lng])];
      routeRef.current = L.polyline(latlngs, { color: '#458132', weight: 4, opacity: 0.9, interactive: false }).addTo(map);
    }
  }, [origin, routeStops]);

  const zoom = (d) => mapRef.current && mapRef.current.setZoom(mapRef.current.getZoom() + d);
  const showSide = routeStops.length > 0 || selected;
  const score = selected && Number.isFinite(Number(selected.rating)) ? Number(selected.rating) : null;

  const wished = useMemo(() => new Set(((saved && saved.wishlist) || []).map((item) => String(item.key))), [saved]);
  const visitedSet = useMemo(() => new Set(((saved && saved.visited) || []).map((item) => String(item.key))), [saved]);

  const selectedKey = selected ? String(selected.id ?? selected.key ?? '') : '';
  const inWishlist = Boolean(selectedKey && (wished.has(selectedKey) || (selected.id != null && wished.has(String(selected.id)))));
  const isVisited = Boolean(selectedKey && (visitedSet.has(selectedKey) || (selected.id != null && visitedSet.has(String(selected.id)))));

  const handleToggle = (kind) => {
    if (!selected) return;
    if (!user) {
      if (onNeedLogin) onNeedLogin();
      return;
    }
    if (onToggleSaved) {
      const local = photoForPlace(selected) || [];
      const remote = typeof selected.foto === 'string' ? selected.foto.trim() : '';
      const img = remote ? [remote, ...local] : (selected.img?.length ? selected.img : local);
      onToggleSaved(kind, {
        ...selected,
        id: selected.id,
        key: String(selected.id ?? selected.nama),
        title: selected.nama || selected.title,
        blurb: selected.deskripsi || selected.blurb,
        img,
      });
    }
  };

  return (
    <div className="explore-wrap">
      <div className={`explore-shell${selected ? ' has-detail' : ''}`} id="exploreShell">
        <div className="ex-mapbox">
          <div id="map" ref={mapEl}></div>

          <div className="ex-mapctrl" role="group" aria-label={t('map.ctrl')}>
            <div className="ex-zoom">
              <button type="button" aria-label={t('map.zoomIn')} onClick={() => zoom(1)}><i className="bi bi-plus-lg"></i></button>
              <button type="button" aria-label={t('map.zoomOut')} onClick={() => zoom(-1)}><i className="bi bi-dash-lg"></i></button>
            </div>
            <div className="map-mode">
              {[['street', 'map.street'], ['satellite', 'map.sat']].map(([id, key]) => (
                <button key={id} type="button" className={basemap === id ? 'active' : ''} onClick={() => setBasemap(id)}>{t(key)}</button>
              ))}
            </div>
          </div>

          {!origin ? (
            <div className="ex-hint">{t('map.hint')}</div>
          ) : null}

          {showSide ? (
            <aside className={`ex-side${sideOpen ? '' : ' is-min'}`}>
              <button
                type="button"
                className="ex-dock"
                aria-expanded={sideOpen}
                onClick={() => setSideOpen((open) => !open)}
              >
                <i className={`bi ${sideOpen ? 'bi-chevron-right' : 'bi-signpost-2'}`}></i>
                {sideOpen ? t('map.sideHide') : (routeStops.length ? t('map.sideRoute', { n: routeStops.length }) : t('map.sideDetail'))}
              </button>
              {sideOpen ? (
              <>
              {routeStops.length > 0 ? (
                <div className={`ex-route${routeCompact ? ' is-compact' : ''}`}>
                  <div className="ex-route-head">
                    <div>
                      <div className="ex-eyebrow">{t('map.route')}</div>
                      <h3 className="ex-route-title">{t('map.near', { n: routeStops.length })}</h3>
                      <p className="ex-route-meta">
                        {t('map.from', { km: routeStops.reduce((sum, p) => sum + (Number(p.km) || 0), 0).toFixed(1) })}
                      </p>
                    </div>
                    <button type="button" className="ex-icon-btn ex-route-close" aria-label={t('map.closeRoute')} onClick={onClearRoute}>
                      <i className="bi bi-x-lg"></i>
                    </button>
                  </div>
                  {routeCompact ? (
                    <button type="button" className="ex-route-expand" onClick={() => setRouteCompact(false)}>
                      {t('map.list')}
                    </button>
                  ) : null}
                  <ol className="ex-route-list">
                    {routeStops.map((p, i) => {
                      const pKey = String(p.id ?? p.key ?? p.nama);
                      const isV = Boolean((p.id != null && visitedSet.has(String(p.id))) || visitedSet.has(pKey));
                      const isW = Boolean((p.id != null && wished.has(String(p.id))) || wished.has(pKey));
                      const active = samePlace(selected, p);
                      return (
                        <li key={p.id != null ? p.id : `${p.nama}-${p.lat}`} className={active ? 'is-active' : ''}>
                          <button
                            type="button"
                            className={`ex-route-hit${isV ? ' is-visited' : ''}${isW ? ' is-wishlist' : ''}`}
                            onClick={() => onSelectPlace && onSelectPlace(p)}
                            title={isV ? `${sentenceCase(p.nama)} (${t('card.visit')})` : isW ? `${sentenceCase(p.nama)} (${t('card.wish')})` : sentenceCase(p.nama)}
                          >
                            <span className="ex-route-num">{i + 1}</span>
                            <span className="ex-route-name">
                              <span>{sentenceCase(p.nama)}</span>
                              {isV ? (
                                <i className="bi bi-check-circle-fill ex-route-badge is-v" aria-hidden="true"></i>
                              ) : null}
                              {isW ? (
                                <i className="bi bi-bookmark-fill ex-route-badge is-w" aria-hidden="true"></i>
                              ) : null}
                            </span>
                            <span className="ex-route-km">{Number(p.km || 0).toFixed(1)} km</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : null}

              {selected ? (
                <article className="ex-detail">
                  <PlacePhoto
                    key={`${selected.id ?? selected.nama}-${selected.foto || selected.lat}`}
                    place={selected}
                    score={score}
                    inWishlist={inWishlist}
                    visited={isVisited}
                    onToggleWishlist={onToggleSaved ? () => handleToggle('wishlist') : null}
                    onToggleVisited={onToggleSaved ? () => handleToggle('visited') : null}
                  />
                  <div className="ex-detail-head">
                    <div className="ex-detail-titles">
                      <div className="ex-eyebrow">{t('map.detail')}</div>
                      <h3 className="ex-detail-name">{sentenceCase(selected.nama)}</h3>
                    </div>
                    <button type="button" className="ex-icon-btn" aria-label={t('map.closeDetail')} onClick={() => onSelectPlace && onSelectPlace(null)}>
                      <i className="bi bi-x-lg"></i>
                    </button>
                  </div>
                  <p className="ex-addr">
                    <i className="bi bi-geo-alt"></i>
                    <span>{sentenceCase(selected.lokasi || selected.kabupaten || 'Pulau Bali')}</span>
                  </p>
                  <div className="ex-tags">
                    {selected.kategori ? <span className="ex-tag">{selected.kategori}</span> : null}
                    {selected.preferensi ? <span className="ex-tag">{selected.preferensi}</span> : null}
                  </div>
                  <p className="ex-desc">{sentenceCase(selected.deskripsi || placeBlurb(selected))}</p>
                  <div className="ex-review">
                    <div className="ex-eyebrow">{t('map.reviews')}</div>
                    {score != null ? (
                      <div className="ex-review-score">
                        <span className="ex-stars" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <i key={n} className={`bi ${n <= Math.round(score) ? 'bi-star-fill' : 'bi-star'}`}></i>
                          ))}
                        </span>
                        <b>{score.toFixed(1)}</b>
                        <span>/ 5</span>
                      </div>
                    ) : null}
                    {selected.detailLoading ? <p>{t('map.loading')}</p> : null}
                    {!selected.detailLoading && reviewsOf(selected).length ? (
                      reviewsOf(selected).slice(0, 2).map((u, i) => (
                        <p className="ex-review-quote" key={`${u.nama_pengulas || 'ulasan'}-${i}`}>
                          {sentenceCase(u.komentar)}
                          {u.nama_pengulas || u.waktu ? (
                            <span className="ex-review-by">
                              {' '}— {u.nama_pengulas || 'Pengunjung'}{u.waktu ? `, ${u.waktu}` : ''}
                            </span>
                          ) : null}
                        </p>
                      ))
                    ) : null}
                    {!selected.detailLoading && score == null && !reviewsOf(selected).length ? (
                      <p>{t('map.noReview')}</p>
                    ) : null}
                  </div>
                  {selected.link || selected.link_maps ? (
                    <a className="ex-open-btn" href={selected.link || selected.link_maps} target="_blank" rel="noreferrer">{t('map.link')}</a>
                  ) : null}
                </article>
              ) : null}
              </>
              ) : null}
            </aside>
          ) : null}

          {error ? <p className="au-msg" role="alert" data-type="error">{error}</p> : null}
        </div>
        {children}
      </div>
    </div>
  );
}
