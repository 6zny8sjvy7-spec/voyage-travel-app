(() => {
  const raw=window.VOYAGE_LOCATION_ENDPOINT ||
    document.querySelector('meta[name="voyage-location-endpoint"]')?.content;
  if(!raw)return;
  if(window.VOYAGE_MAP_QA&&/^\/(?!\/)[\w/-]+$/.test(raw)){
    window.VoyageLocation={endpoint:raw};
    return;
  }
  try{
    const url=new URL(raw);
    const local=url.protocol==='http:'&&url.hostname==='127.0.0.1'&&location.hostname==='127.0.0.1';
    if((url.protocol!=='https:'&&!local)||url.pathname!=='/v1/locate'||url.username||url.password||url.search||url.hash)return;
    window.VoyageLocation={endpoint:url.href,activity:new URL('/v1/activity',url).href};
  }catch{}
})();
