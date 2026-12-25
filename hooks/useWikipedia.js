'use client';

import { useState, useEffect } from 'react';

const cache = new Map();

function truncateExtract(text, max = 320) {
    if (!text || text.length <= max) return text;
    const cut = text.lastIndexOf('. ', max);
    return cut > max * 0.45 ? text.slice(0, cut + 1) : text.slice(0, max) + '…';
}

async function fetchSummary(title, lang, signal) {
    const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.type === 'disambiguation' || !data.extract) return null;
    return {
        extract: truncateExtract(data.extract),
        url: data.content_urls?.desktop?.page ?? null,
        thumbnail: data.thumbnail?.source ?? null,
        lang,
    };
}

/** @param {[('fr'|'en'), string][]} titles pages à essayer dans l'ordre (référence stable) */
export default function useWikipedia(titles) {
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!titles.length) { setResult(null); setLoading(false); return undefined; }

        const key = titles.map((t) => t.join(':')).join('|');
        if (cache.has(key)) { setResult(cache.get(key)); setLoading(false); return undefined; }

        const controller = new AbortController();
        setLoading(true);
        setResult(null);

        (async () => {
            try {
                for (const [lang, title] of titles) {
                    const res = await fetchSummary(title, lang, controller.signal);
                    if (res) {
                        cache.set(key, res);
                        setResult(res);
                        setLoading(false);
                        return;
                    }
                }
                cache.set(key, null);
                setLoading(false);
            } catch (e) {
                if (e.name !== 'AbortError') setLoading(false);
            }
        })();

        return () => controller.abort();
    }, [titles]);

    return { result, loading };
}
