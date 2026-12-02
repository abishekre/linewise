// Cloudflare names its data centres by airport code. People don't read "CNN" as Kannur,
// so the result line shows the city with the code in brackets.
const CITY: Record<string, string> = {
  AMD: 'Ahmedabad', BBI: 'Bhubaneswar', BLR: 'Bengaluru', BOM: 'Mumbai', CCU: 'Kolkata', CNN: 'Kannur', COK: 'Kochi',
  DEL: 'Delhi', GAU: 'Guwahati', HYD: 'Hyderabad', IXC: 'Chandigarh', JAI: 'Jaipur', KNU: 'Kanpur', LKO: 'Lucknow',
  MAA: 'Chennai', NAG: 'Nagpur', PAT: 'Patna', PNQ: 'Pune', TRV: 'Thiruvananthapuram', VTZ: 'Visakhapatnam', IXR: 'Ranchi',
  CMB: 'Colombo', DAC: 'Dhaka', KTM: 'Kathmandu', KHI: 'Karachi', LHE: 'Lahore', ISB: 'Islamabad', MLE: 'Malé',
  SIN: 'Singapore', KUL: 'Kuala Lumpur', BKK: 'Bangkok', CGK: 'Jakarta', MNL: 'Manila', HKG: 'Hong Kong', TPE: 'Taipei',
  NRT: 'Tokyo', KIX: 'Osaka', ICN: 'Seoul', SYD: 'Sydney', MEL: 'Melbourne', AKL: 'Auckland',
  DXB: 'Dubai', AUH: 'Abu Dhabi', DOH: 'Doha', BAH: 'Bahrain', KWI: 'Kuwait', MCT: 'Muscat', RUH: 'Riyadh', JED: 'Jeddah',
  LHR: 'London', MAN: 'Manchester', DUB: 'Dublin', AMS: 'Amsterdam', FRA: 'Frankfurt', CDG: 'Paris', MAD: 'Madrid',
  MXP: 'Milan', ZRH: 'Zurich', VIE: 'Vienna', WAW: 'Warsaw', ARN: 'Stockholm', CPH: 'Copenhagen', HEL: 'Helsinki',
  IAD: 'Ashburn', EWR: 'Newark', JFK: 'New York', ORD: 'Chicago', DFW: 'Dallas', ATL: 'Atlanta', MIA: 'Miami',
  LAX: 'Los Angeles', SJC: 'San Jose', SEA: 'Seattle', DEN: 'Denver', YYZ: 'Toronto', YVR: 'Vancouver',
  GRU: 'São Paulo', EZE: 'Buenos Aires', SCL: 'Santiago', BOG: 'Bogotá', JNB: 'Johannesburg', CPT: 'Cape Town',
  NBO: 'Nairobi', LOS: 'Lagos', CAI: 'Cairo',
};

export function coloName(code?: string | null): string {
  if (!code) return '';
  const c = code.toUpperCase();
  return CITY[c] ? `${CITY[c]} (${c})` : c;
}
