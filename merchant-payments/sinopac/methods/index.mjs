import google from './google.mjs';
import samsung from './samsung.mjs';
import jko from './jko.mjs';
import px from './px.mjs';
import ipass from './ipass.mjs';
import plus from './plus.mjs';
import easy from './easy.mjs';
import card from './card.mjs';
import cup from './cup.mjs';
import twqrPos from './twqr-pos.mjs';

export const sinopacMethods = Object.freeze({ google, samsung, jko, px, ipass, plus, easy, card, cup, twqr_pos: twqrPos });
export const sinopacOnlineMethods = Object.freeze(Object.fromEntries(
  Object.entries(sinopacMethods).filter(([, method]) => !method.offline).map(([id, method]) => ['sinopac_' + id, method])
));
