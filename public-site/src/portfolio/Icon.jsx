import React from 'react';

const paths = {
  works: 'M3 8V6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Zm0 2h18',
  publications: 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14',
  snaps: 'M8 6l1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2H8Zm8 6.5a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  outbound: 'M6 18 18 6M7 6h11v11',
  back: 'M19 12H5m6-6-6 6 6 6',
  previous: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  index: 'M4 5h16M4 12h16M4 19h16',
  gallery: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  compact: 'M3 3h4v4H3zM10 3h4v4h-4zM17 3h4v4h-4zM3 10h4v4H3zM10 10h4v4h-4zM17 10h4v4h-4zM3 17h4v4H3zM10 17h4v4h-4zM17 17h4v4h-4z',
  copy: 'M9 9h11v12H9zM6 16H4V3h11v3',
  check: 'm4 12 5 5L20 6',
  play: 'M7 4l13 8-13 8Z',
  pdf: 'M14 3H5v18h14V8l-5-5Zm0 0v5h5M9 12h6M9 16h4'
};

export function PortfolioIcon({name, size = 18}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]}/>
  </svg>;
}
