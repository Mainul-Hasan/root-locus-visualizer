/** Classic textbook examples. Root Locus Calculator & Visualizer · © Mohammad Mainul Hasan */
export interface Preset {
  id: string;
  name: string;
  expr: string;
  mode: 'open' | 'closed';
  hint: string;
}

export const PRESETS: Preset[] = [
  { id: 'second', name: 'Simple 2nd-order', expr: '1 / (s*(s + 4))', mode: 'open', hint: 'Breakaway at s = −2; asymptotes at ±90°' },
  { id: 'third', name: '3rd-order with jω crossing', expr: '1 / (s*(s + 1)*(s + 2))', mode: 'open', hint: 'K_crit = 6 at ω = √2 rad/s' },
  { id: 'departure', name: 'Complex poles (angle of departure)', expr: '(s + 2) / (s*(s + 4)*(s^2 + 2*s + 5))', mode: 'open', hint: 'Departure from −1 ± j2, three asymptotes' },
  { id: 'arrival', name: 'Complex zeros (angle of arrival)', expr: '(s^2 + 2*s + 5) / (s*(s + 2)*(s + 4))', mode: 'open', hint: 'Branches arrive at −1 ± j2' },
  { id: 'circle', name: 'Circular locus (breakaway & break-in)', expr: '(s + 3) / (s*(s + 2))', mode: 'open', hint: 'Circle centred at −3, radius √3' },
  { id: 'repeated', name: 'Repeated poles', expr: '1 / (s + 1)^3', mode: 'open', hint: 'Triple pole: departures at 180°, ±60°' },
];
