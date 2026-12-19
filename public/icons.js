const parts={
  shelf:'<path d="M3 4h4v16H3zM10 4h3v16h-3zM15 5l3-1 4 15-3 1zM3 8h4M10 16h3"/>',
  play:'<path d="M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3zM12 6v15"/>',
  wrong:'<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M3 7h4M3 12h4M3 17h4m4-7 5 5m0-5-5 5"/>',
  star:'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z"/>',
  stats:'<path d="M4 20V10m8 10V4m8 16v-7" stroke-width="3"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/>',
  model:'<path d="m12 2 10 6-10 6L2 8zm-10 11 10 6 10-6M2 17l10 6 10-6"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  left:'<path d="m15 5-7 7 7 7"/>',
  right:'<path d="m9 5 7 7-7 7"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  send:'<path d="M12 20V4m-7 7 7-7 7 7"/>',
  tip:'<path d="M9 17c0-3-4-4-4-8a7 7 0 1 1 14 0c0 4-4 5-4 8zm1 4h4"/>',
  magic:'<path d="m10 4 2.4 6.6L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2.4zM19 2v6m-3-3h6"/>',
  check:'<path d="m5 12 5 5L20 7"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>',
  adjust:'<path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
  pencil:'<path d="m4 16 12-12 4 4-12 12-5 1zm9-9 4 4"/>',
  route:'<path d="M5 17V8a3 3 0 0 1 3-3h5m-3-3 3 3-3 3m9-1v9a3 3 0 0 1-3 3h-5m3-3-3 3 3 3"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>',
  reload:'<path d="M3 12a9 9 0 1 0 3-6l-3 3m0-6v6h6"/>',
  lang:'<path d="M3 6h11M8 3v3m4 0c0 5-4 10-9 11m2-8 5 6m2 6 5-13 5 13m-8-4h6"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
export function icon(id,size=18,fill=false){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+parts[id]+'</svg>';
}
