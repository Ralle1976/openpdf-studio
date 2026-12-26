import { useMemo, useState } from 'react';

import manifest from '../../docs/help-manifest.json';
import { useLocale, useWords } from './locale';

export type VideoTargetAction =
  | 'open-sample'
  | 'open-form-demo'
  | 'open-compare-demo'
  | 'open-ocr-demo'
  | 'open-help';

interface VideoGuidesTabProps {
  onRunAction: (action: VideoTargetAction) => void;
}

export function VideoGuidesTab({ onRunAction }: VideoGuidesTabProps) {
  const t = useWords();
  const locale = useLocale();
  const [category, setCategory] = useState<string>('all');

  const categories = useMemo(() => {
    const map = new Map<string, readonly [string, string]>();
    for (const v of manifest.videos) {
      if (!map.has(v.category)) map.set(v.category, [v.categoryLabelDe, v.categoryLabelEn]);
    }
    return [...map.entries()];
  }, []);

  const german = locale === 'de';

  const visibleVideos = useMemo(
    () =>
      category === 'all'
        ? manifest.videos
        : manifest.videos.filter((v) => v.category === category),
    [category],
  );

  return (
    <div>
      <p className="dialog__lead">
        {t('Studio-voiced walkthroughs using the Orus voice explain every major PDF workflow directly inside the app without leaving your browser.')}
      </p>

      <div className="helpcenter__filters" role="group" aria-label={t('Filter video categories')}>
        <button
          type="button"
          className={`helpcenter__tab ${category === 'all' ? 'helpcenter__tab--active' : ''}`}
          onClick={() => setCategory('all')}
        >
          {t('All videos')}
        </button>
        {categories.map(([cat, label]) => (
          <button
            key={cat}
            type="button"
            className={`helpcenter__tab ${category === cat ? 'helpcenter__tab--active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {german ? label[0] : label[1]}
          </button>
        ))}
      </div>

      <div className="helpcenter__videogrid">
        {visibleVideos.map((v) => {
          const title = german ? v.titleDe : v.titleEn;
          const srcWebm = `./videos/${v.id}-${v.slug}.webm`;
          const srcMp4 = `./videos/${v.id}-${v.slug}.mp4`;
          return (
            <article key={v.id} className="helpcenter__videocard">
              <div className="helpcenter__videometa">
                <span>{german ? v.categoryLabelDe : v.categoryLabelEn}</span>
                <span>{german ? v.durationLabel : v.durationLabelEn}</span>
              </div>
              <h3 className="helpcenter__cardtitle">
                {v.id}. {title}
              </h3>
              <p className="helpcenter__cardbody">{german ? v.summaryDe : v.summaryEn}</p>
              <video
                className="helpcenter__videoplayer"
                controls
                preload="none"
                playsInline
                aria-label={title}
              >
                <source src={srcWebm} type="video/webm" />
                <source src={srcMp4} type="video/mp4" />
              </video>
              <details className="helpcenter__transcript">
                <summary>{t('Read narration transcript')}</summary>
                {/* The videos are voiced in German alone: the English page says what it shows. */}
                {!german && <p>{t('The narration is in German.')}</p>}
                <p>{v.narrationDe}</p>
              </details>
              {v.targetAction !== 'open-help' && (
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => onRunAction(v.targetAction as VideoTargetAction)}
                >
                  {t('Launch workflow demo')}
                </button>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
