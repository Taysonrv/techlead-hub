import assert from 'node:assert/strict';
import test from 'node:test';
import {selectPopupCandidates, recordPopupArrivals} from '../src/utils/notificationPopup.ts';
const now=Date.parse('2026-11-13T18:00:00Z');
const item=(key,kind,age)=>({key,kind,occurredAt:new Date(now-age).toISOString()});
test('popups incluem versões e Tasks recentes, sem repetir exibidos ou avisos antigos',()=>{
 const rows=[item('a','APP_VERSION',1000),item('b','AZURE_COMPLETED',2000),item('c','SIMER_VERSION',3000),item('d','USER_ONLINE',100),item('old','OPERATION_ALERT',600000),item('future','CHAT_MENTION',-1000)];
 assert.deepEqual(selectPopupCandidates(rows,new Set(['a']),now,2).map(i=>i.key),['b','c']);
});
test('fila preserva excedentes para o próximo lote e respeita capacidade zero',()=>{
 const rows=[item('a','TEAM_ACTION',1000),item('b','AZURE_UPDATED',2000),item('c','KNOWN_PROBLEM',3000)];
 const first=selectPopupCandidates(rows,new Set(),now,2);
 assert.deepEqual(first.map(i=>i.key),['a','b']);
 assert.deepEqual(selectPopupCandidates(rows,new Set(first.map(i=>i.key)),now,2).map(i=>i.key),['c']);
 assert.deepEqual(selectPopupCandidates(rows,new Set(),now,0),[]);
 assert.equal(rows.length,3);
});

test('a primeira carga não reexibe histórico e a sincronização seguinte avisa uma vez', () => {
  const old = item('old', 'AZURE_UPDATED', 15 * 60_000);
  const rows = [old, item('task', 'AZURE_COMPLETED', 14 * 60_000), item('ticket', 'OPERATION_ALERT', 7 * 60_000),
    item('online','USER_ONLINE',100), item('ancient','AZURE_UPDATED', 2 * 60 * 60_000),
    item('meeting','MEETING_REMINDER',10 * 60_000)];
  const initial = recordPopupArrivals(null, [old], now);
  const arrivals = recordPopupArrivals(initial, rows, now);
  assert.deepEqual(selectPopupCandidates(rows, new Set(), now, 10, arrivals).map(i=>i.key), ['task','ticket']);
  assert.deepEqual(selectPopupCandidates(rows, new Set(['task','ticket']), now, 10, arrivals), []);
  const later = now + 6 * 60_000;
  assert.deepEqual(selectPopupCandidates(rows, new Set(), later, 10, recordPopupArrivals(arrivals, rows, later)), []);
});

test('após falha nativa o aviso continua disponível ao restaurar o Hub', () => {
  const event = item('failed', 'CHAT_MESSAGE', 8 * 60_000);
  const failed = new Set(['failed']);
  assert.deepEqual(selectPopupCandidates([event], new Set(), now, 1, null, failed), [event]);
  assert.deepEqual(selectPopupCandidates([event], failed, now, 1, null, failed), []);
  assert.deepEqual(selectPopupCandidates([event], new Set(), now + 3600_000, 1, null, failed), []);
});

test('uma consulta vazia também inicia a sessão e o tempo de espera não consome a janela do aviso', () => {
  const baseline = recordPopupArrivals(null, [], now);
  const task = item('sync', 'AZURE_UPDATED', 299_999);
  const arrivals = recordPopupArrivals(baseline, [task], now);
  assert.deepEqual(selectPopupCandidates([task], new Set(), now + 5000, 1, arrivals), [task]);
});
