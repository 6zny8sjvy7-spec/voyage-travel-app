import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCollectionLocator} from './collection-location.mjs';

function googlePlace(name,latitude,longitude,id) {
  return `https://www.google.com/maps/place/${encodeURIComponent(name)}/data=!1s${id}!8m2!3d${latitude}!4d${longitude}`;
}

test('repair rejects a declared country conflict before looking for a similarly named station',async()=>{
  const locator=createCollectionLocator(null,{
    fetcher:()=>assert.fail('No upstream lookup expected after country conflict')
  });
  const station=googlePlace('Seoul station',3.1,101.6,'station1234');
  assert.equal((await locator.repair({country:'KR',url:station})).reason,'destination-country-conflict');
  locator.close();
});

test('public coordinates require exact identity and do not silently override contradictory evidence',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'voyage-publisher-'));
  const publicSource={country:'TW', name:'一號館',lat:25,lon:121,
    level:'place',source:'Taiwan Government Open Data',positionField:'座標',
    address:'新北市示意區示意路1號',
    sourceUrl:'https://example.org/published-table',licenseUrl:'https://example.org/license',
    licenses:[['Fixture agency','TW-OGL-1.0']]};
  const records=[
    {...publicSource, id:'fixture-1', identity:'fixture1234'},
    {...publicSource, id:'fixture-2', identity:'fixture4567',lon:121.0002},
    {...publicSource, id:'fixture-3', identity:'fixture7890',lon:121.003},
  ];
  try {
    const file=join(dir,'published.json');
    await writeFile(file,JSON.stringify(records));
    const locator=createCollectionLocator(null,{officialEvidencePath:file});
    const repair=id=>locator.repair({country:'TW',url:googlePlace('一號館',25,121,id)});
    assert.equal((await repair('fixture1234')).reason,'official-coordinate-origin-unconfirmed');
    assert.equal((await repair('fixture5678')).reason,'no-open-identity-match');
    const match=await repair('fixture4567');
    assert.equal(match.status,'located');
    assert.equal(match.place.lon,121.0002);
    assert.equal((await repair('fixture7890')).reason,'official-position-conflict');
    locator.close();
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('Thai names, nearby branches and distance never substitute for a known exact point',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'voyage-dining-contact-'));
  try {
    const file=join(dir,'osm.json');
    await writeFile(file,JSON.stringify([{id:'node/test',country:'TH',name:'ก๋วยจั๊บร้านตัวอย่าง',names:['ก๋วยจั๊บร้านตัวอย่าง'],contactAlias:'GuayJubTestVenue',address:'86 ถนนตัวอย่าง',lat:13.75,lon:100.52,source:'OpenStreetMap',licenses:[['OpenStreetMap contributors','ODbL-1.0']]}]));
    const locator=createCollectionLocator(null,{osmPath:file,exactSharePreview:true});
    for(const [name,lat] of [['Kuay Jab Test Venue',13.7501],['Kuay Jab Test Venue East',13.7501],['Kuay Jab Test Venue',13.76]]){
      const request={country:'TH',url:googlePlace(name,lat,100.52,'sample1234')};
      for(const method of ['locate','repair']){
        const result=await locator[method](request);assert.equal(result.status,'located');
        assert.deepEqual([result.place.lat,result.place.lon],[lat,100.52]);
      }
    }
    locator.close();
    const production=createCollectionLocator(null,{osmPath:file});
    const result=await production.repair({country:'TH',url:googlePlace('Kuay Jab Test Venue',13.7501,100.52,'sample1234')});
    assert.equal(result.reason,'google-coordinate-license-unverified');assert.equal(result.coordinateConfirmed,true);assert.equal(result.place,undefined);
    production.close();
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('an explicit venue, published bilingual street and postal code can locate a shop at mall precision',async()=>{
  const {createVenueLookup,createBuildingLookup}=await import('./place-evidence.mjs');
  const place={id:'way/1',country:'TH',name:'Chibuya 19',names:['Chibuya 19'],
    level:'mall',street:'ถนนตัวอย่าง',postal:'12345',sourceUrl:'https://www.openstreetmap.org/way/1'};
  const roads=[{country:'TH',names:['Sample Road','ถนนตัวอย่าง']}];
  const mall=createVenueLookup([place,place],roads);
  const target={names:['QA Shop'], address:'2F82 อาคาร ชิบูญ่า Sample Rd, Bangkok 12345'};
  const [match]=mall(target,'TH');
  assert.equal(mall(target,'TH').length,1);
  assert.equal(match.floor,'2F');
  assert.equal(match.unit,'2F82');
  assert.equal(match.level,'mall');
  assert.equal(mall({...target,address:target.address.replace('12345','54321')},'TH').length,0);
  assert.equal(mall({...target,address:target.address.replace('ชิบูญ่า','ชิบูญ่า 20')},'TH').length,0);
  const building=createBuildingLookup([{...place,level:'building',house:'264'}],roads);
  assert.equal(building('262 Sample Rd, Bangkok 12345','TH').length,0);
  assert.equal(building('264 Sample Rd, Bangkok 12345','TH')[0].level,'building');
});
