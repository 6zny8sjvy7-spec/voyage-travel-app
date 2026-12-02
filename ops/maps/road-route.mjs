// Isolated, low-volume routing probe. Upstream is replaceable for private self-hosting later.
export function createRoadRouter({fetcher=fetch}={}) {
  let busy=false, lastStart=0;
  return async function route(points) {
    if(points.length<2||points.length>12||points.some(p=>!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))){
      return {status:'pending',reason:'unverified-waypoint'};
    }
    if(busy||Date.now()-lastStart<1000)return {status:'pending',reason:'routing-busy'};
    busy=true;
    lastStart=Date.now();
    try {
      const ordered=points.map(p=>p.lon.toFixed(6)+','+p.lat.toFixed(6)).join(';');
      const url=new URL('https://routing.openstreetmap.de/routed-car/route/v1/driving/'+ordered);
      url.search=new URLSearchParams({overview:'full',geometries:'geojson',steps:'false',radiuses:points.map(()=>'100').join(';')});
      const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000),
        headers:{'User-Agent':'VOYAGE-Isolated-Route/1.0 (https://github.com/6zny8sjvy7-spec/voyage-travel-app)'}});
      if(!response.ok){
        await response.body?.cancel();
        return {status:'pending',reason:'upstream-http-'+response.status};
      }
      const result=await response.json();
      const route=result.routes?.[0];
      const vertices=route?.geometry?.coordinates;
      if(result.code!=='Ok'||route?.geometry?.type!=='LineString'||route.legs?.length!==points.length-1||
        !Array.isArray(vertices)||vertices.length<2||vertices.length>20000||
        vertices.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90)||
        result.waypoints?.length!==points.length||!Number.isFinite(route.distance)){
        return {status:'pending',reason:'no-road-route'};
      }
      return {status:'routed',geometry:route.geometry,distanceMeters:route.distance,legs:route.legs.length,
        waypoints:result.waypoints.map(w=>w.location),source:'OSRM / FOSSGIS · © OpenStreetMap contributors'};
    } catch {return {status:'pending',reason:'road-service-unavailable'};}
    finally{busy=false;}
  };
}
