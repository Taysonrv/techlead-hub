import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {CalendarWeatherService} from '../src/services/CalendarWeatherService';
import {systemConfigurationService} from '../src/services/SystemConfigurationService';
import {prisma} from '../src/database/prisma';

function configureWeatherEnvironment(t: TestContext, weatherKey: string) {
  const previousWeatherKey = process.env.WEATHER_API_KEY;
  const previousSystemKey = process.env.SYSTEM_CONFIG_KEY;
  process.env.WEATHER_API_KEY = weatherKey;
  process.env.SYSTEM_CONFIG_KEY = randomBytes(32).toString('hex');
  t.after(() => {
    if (previousWeatherKey === undefined) delete process.env.WEATHER_API_KEY;
    else process.env.WEATHER_API_KEY = previousWeatherKey;
    if (previousSystemKey === undefined) delete process.env.SYSTEM_CONFIG_KEY;
    else process.env.SYSTEM_CONFIG_KEY = previousSystemKey;
  });
}

test('compartilha a chave do ambiente e carrega a previsão no Desktop sem variável local', async t => {
  const key = 'weather-dev-test-fixture';
  configureWeatherEnvironment(t, key);
  const originalRead = prisma.systemSetting.findUnique;
  const originalWrite = prisma.systemSetting.createMany;
  let stored: { value: string } | null = null;
  let writes = 0;
  prisma.systemSetting.findUnique = (async ({ where }: { where: { key: string } }) => {
    assert.equal(where.key, 'weatherApiKey');
    return stored;
  }) as typeof originalRead;
  prisma.systemSetting.createMany = (async ({ data, skipDuplicates }: { data: Array<{ key: string; value: string; encrypted: boolean }>; skipDuplicates: boolean }) => {
    const [entry] = data;
    assert.ok(entry);
    assert.equal(entry.key, 'weatherApiKey');
    assert.equal(entry.encrypted, true);
    assert.equal(skipDuplicates, true);
    assert.match(entry.value, /^v1:/);
    assert.ok(!entry.value.includes(key));
    stored = { value: entry.value };
    writes++;
    return { count: 1 };
  }) as typeof originalWrite;
  t.after(() => {
    prisma.systemSetting.findUnique = originalRead;
    prisma.systemSetting.createMany = originalWrite;
  });

  const requests = t.mock.method(globalThis, 'fetch', async (input: URL) => {
    const url = new URL(input);
    assert.equal(url.searchParams.get('key'), key);
    if (url.pathname.endsWith('/current.json')) return new Response('{}', { status: 200 });

    assert.equal(url.pathname, '/v1/forecast.json');
    assert.equal(url.searchParams.get('q'), '-17.79,-50.91');
    return Response.json({
      location: { name: 'Rio Verde', region: 'Goiás', country: 'Brazil' },
      forecast: { forecastday: [{
        date: '2026-12-04',
        day: { mintemp_c: 20, maxtemp_c: 30, daily_chance_of_rain: 50, condition: { text: 'Chuva', icon: '//cdn.weatherapi.com/weather/64x64/day/302.png' } },
      }] },
    });
  });

  assert.equal(await systemConfigurationService.shareWeatherApiKeyFromEnvironment(), true);
  process.env.WEATHER_API_KEY = 'other-local-test-key';
  assert.equal(await systemConfigurationService.shareWeatherApiKeyFromEnvironment(), false);
  assert.equal(await systemConfigurationService.getWeatherApiKey(), key);
  assert.equal(writes, 1);

  delete process.env.WEATHER_API_KEY;
  const weather = new CalendarWeatherService();
  t.mock.method(weather, 'getLocation', async () => 'Rio Verde, GO');
  const result = await weather.getForecast(1);
  assert.equal(result.configured, true);
  assert.equal(result.city, 'Rio Verde, GO');
  assert.equal(result.days.length, 1);
  assert.match(result.days[0]!.iconUrl, /^https:\/\/cdn.weatherapi.com\//);
  assert.equal(requests.mock.callCount(), 2);
  assert.ok(!JSON.stringify(result).includes(key));
});

test('chave do ambiente recusada pela WeatherAPI não é compartilhada', async t => {
  configureWeatherEnvironment(t, 'invalid-local-test-fixture');
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 401 }));
  const originalRead = prisma.systemSetting.findUnique;
  const originalWrite = prisma.systemSetting.createMany;
  prisma.systemSetting.findUnique = (async () => null) as typeof originalRead;
  const write = t.mock.fn(async () => ({ count: 1 }));
  prisma.systemSetting.createMany = write as typeof originalWrite;
  t.after(() => {
    prisma.systemSetting.findUnique = originalRead;
    prisma.systemSetting.createMany = originalWrite;
  });

  await assert.rejects(systemConfigurationService.shareWeatherApiKeyFromEnvironment(), /não foi aceita/);
  assert.equal(write.mock.callCount(), 0);
});

test('chave do clima é validada antes de gravar',async(t)=>{
 t.mock.method(systemConfigurationService,'loadIntoEnvironment',async()=>new Set<string>());
 t.mock.method(globalThis,'fetch',async()=>new Response('{}',{status:401}));
 const original=prisma.$executeRaw;let writes=0;prisma.$executeRaw=(async()=>{writes++;return 1;}) as typeof original;t.after(()=>{prisma.$executeRaw=original;});
 await assert.rejects(()=>systemConfigurationService.save({weatherApiKey:'invalid-weather-fixture'},1),/não foi aceita/);
 assert.equal(writes,0);
});

test('estado da configuração expõe somente presença da chave do clima',async(t)=>{
 const prior=process.env.WEATHER_API_KEY;process.env.WEATHER_API_KEY='weather-test-fixture';
 t.after(()=>{if(prior===undefined)delete process.env.WEATHER_API_KEY;else process.env.WEATHER_API_KEY=prior;});
 t.mock.method(systemConfigurationService,'loadIntoEnvironment',async()=>new Set(['weatherApiKey']));
 const status=await systemConfigurationService.status();assert.equal(status.weatherConfigured,true);assert.equal('weatherApiKey' in status,false);assert.ok(!JSON.stringify(status).includes('weather-test-fixture'));
});

test('chave válida é salva criptografada e o estado não revela o valor',async(t)=>{
 const oldWeather=process.env.WEATHER_API_KEY,oldShared=process.env.SYSTEM_CONFIG_KEY;
 process.env.SYSTEM_CONFIG_KEY='fixture'.repeat(8);
 t.after(()=>{if(oldWeather===undefined)delete process.env.WEATHER_API_KEY;else process.env.WEATHER_API_KEY=oldWeather;if(oldShared===undefined)delete process.env.SYSTEM_CONFIG_KEY;else process.env.SYSTEM_CONFIG_KEY=oldShared;});
 t.mock.method(systemConfigurationService,'loadIntoEnvironment',async()=>new Set(['weatherApiKey']));
 t.mock.method(globalThis,'fetch',async()=>new Response('{}',{status:200}));
 const originalWrite=prisma.$executeRaw,originalAudit=prisma.auditLog.create;let saved:any[]=[];
 prisma.$executeRaw=(async(...args:any[])=>{saved=args.slice(1);return 1;}) as typeof originalWrite;
 prisma.auditLog.create=(async()=>({})) as typeof originalAudit;
 t.after(()=>{prisma.$executeRaw=originalWrite;prisma.auditLog.create=originalAudit;});
 const result=await systemConfigurationService.save({weatherApiKey:'weather-valid-fixture'},7);
 assert.equal(saved[0],'weatherApiKey');assert.match(saved[1],/^v1:/);assert.ok(!saved[1].includes('weather-valid-fixture'));
 assert.equal(result.weatherConfigured,true);assert.equal(result.weatherCredentialSource,'central');assert.equal('weatherApiKey' in result,false);
});
