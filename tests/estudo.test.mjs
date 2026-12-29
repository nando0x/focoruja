import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadShared } from './helpers.mjs';

const plain = (x) => (x ? JSON.parse(JSON.stringify(x)) : x);

test('modo estudo ligado por padrão, painel à esquerda', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.DEFAULT_SETTINGS.studyMode, true);
  assert.equal(YTK.DEFAULT_SETTINGS.studySide, 'left');
  assert.ok(YTK.SETTINGS_META.some((m) => m.key === 'studyMode'));
});

test('studyDock: monitor ultrawide no modo teatro encaixa o painel na faixa da esquerda', () => {
  const { YTK } = loadShared();
  // player 2540×760, vídeo 16:9 ocupa ~1351 px no meio: sobram ~594 px de cada lado
  const d = plain(YTK.studyDock({ width: 2540, height: 760, aspect: 16 / 9, side: 'left', controls: 60 }));
  assert.equal(d.side, 'left');
  assert.equal(d.width, 440);
  assert.equal(d.top, 76, 'um pouco abaixo do topo do player (10% da altura)');
  assert.equal(d.height, 760 - 76 - 72);
  const gap = (2540 - 760 * 16 / 9) / 2;
  assert.ok(d.left >= 24 && d.left + d.width <= gap - 24, 'cabe na faixa sem encostar no vídeo');
});

test('studyDock: lado direito fica espelhado', () => {
  const { YTK } = loadShared();
  const l = YTK.studyDock({ width: 2540, height: 760, aspect: 16 / 9, side: 'left', controls: 60 });
  const r = YTK.studyDock({ width: 2540, height: 760, aspect: 16 / 9, side: 'right', controls: 60 });
  assert.equal(r.side, 'right');
  assert.equal(r.width, l.width);
  assert.ok(Math.abs((2540 - (r.left + r.width)) - l.left) <= 1);
  const videoRight = 2540 - (2540 - 760 * 16 / 9) / 2;
  assert.ok(r.left >= videoRight + 24, 'não cobre o vídeo');
});

test('studyDock: tela comum (16:9) não tem espaço e devolve null', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.studyDock({ width: 1920, height: 1080, aspect: 16 / 9, controls: 60 }), null);
  assert.equal(YTK.studyDock({ width: 1920, height: 800, aspect: 16 / 9, controls: 60 }), null); // sobram 249 px por lado
});

test('studyDock: vídeo 4:3 abre espaço mesmo em tela menor', () => {
  const { YTK } = loadShared();
  const d = YTK.studyDock({ width: 1920, height: 900, aspect: 4 / 3, controls: 60 });
  assert.ok(d && d.width >= 300);
});

test('studyDock: medidas faltando ou estranhas', () => {
  const { YTK } = loadShared();
  assert.equal(YTK.studyDock(), null);
  assert.equal(YTK.studyDock({ width: 0, height: 760 }), null);
  assert.equal(YTK.studyDock({ width: 'x', height: 760 }), null);
  // sem proporção conhecida usa 16:9
  assert.deepEqual(plain(YTK.studyDock({ width: 2540, height: 760, aspect: NaN, controls: 60 })),
    plain(YTK.studyDock({ width: 2540, height: 760, aspect: 16 / 9, controls: 60 })));
  // player alto: o espaço em cima não passa de 96 px
  assert.equal(YTK.studyDock({ width: 3840, height: 1400, aspect: 16 / 9, controls: 60 }).top, 96);
  // player mais baixo: o painel sobe para caber, sem passar de 16 px do topo
  const low = YTK.studyDock({ width: 2540, height: 348, aspect: 16 / 9, controls: 60 });
  assert.equal(low.top, 16);
  assert.ok(low.height >= 260);
  // player baixo demais para o painel
  assert.equal(YTK.studyDock({ width: 2540, height: 300, aspect: 16 / 9, controls: 60 }), null);
  // lado desconhecido vira esquerda
  assert.equal(YTK.studyDock({ width: 2540, height: 760, side: 'cima' }).side, 'left');
});
