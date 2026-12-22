// Generate labels on the device. Nothing about the browser, network or
// location is used to choose a country for the player.
const regions =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(
    ' '
  );
const pinned = ['RU', 'KZ', 'BY', 'KG', 'UZ', 'AM', 'GE', 'AZ', 'TJ', 'UA', 'MD'];
export const countryCode = (value) => (regions.includes(value) ? value : '');

let choices;
function list() {
  if (choices) return choices;
  let names;
  try {
    names = new Intl.DisplayNames(['ru'], { type: 'region' });
  } catch {}
  const other = regions.filter((x) => !pinned.includes(x));
  const name = (id) => names?.of(id) || id;
  choices = [...pinned, ...other.sort((a, b) => name(a).localeCompare(name(b), 'ru'))].map((id) => [
    id,
    name(id),
  ]);
  return choices;
}
export function countryOptions(country, first) {
  return (
    (first ? '<option value="" selected disabled>Выбрать</option>' : '') +
    list()
      .map(
        ([code, label]) =>
          '<option value="' +
          code +
          '"' +
          (!first && country === code ? ' selected' : '') +
          '>' +
          label +
          '</option>'
      )
      .join('') +
    '<option value="skip"' +
    (!first && !country ? ' selected' : '') +
    '>Не указывать</option>'
  );
}
