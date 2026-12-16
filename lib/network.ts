import "server-only";
import { Resolver } from "node:dns/promises";
import { isIPv4, isIPv6 } from "node:net";

// Names the network an address belongs to, using Team Cymru's public IP-to-network DNS service.
// Only the first part of the address is looked up (the /24, or the /48 for IPv6). That is enough to
// find the network, and the visitor's full address never leaves this server.

const resolver = new Resolver({ timeout: 1500, tries: 2 });
const names = new Map<string, string>();

function lookupName(ip: string): string | null {
  if (isIPv4(ip)) {
    const [a, b, c] = ip.split(".");
    if (a === "10" || a === "127" || a === "0" || (a === "192" && b === "168")) return null;
    return `0.${c}.${b}.${a}.origin.asn.cymru.com`;
  }
  if (isIPv6(ip)) {
    const groups = ip.split("::")[0].split(":").filter(Boolean).slice(0, 3);
    while (groups.length < 3) groups.push("0");
    const nibbles = groups.map((g) => g.padStart(4, "0")).join("");
    if (/^(0000|fe80|f[cd])/i.test(nibbles)) return null;
    return `${[...nibbles].reverse().join(".")}.origin6.asn.cymru.com`;
  }
  return null;
}

// Registered names that read badly or differ from what everyone calls the company.
const FAMILIAR: [RegExp, string][] = [
  [/comcast/i, "Comcast"],
  [/verizon|cellco/i, "Verizon"],
  [/charter comm|spectrum/i, "Spectrum (Charter)"],
  [/t-mobile usa/i, "T-Mobile"],
  [/at&t/i, "AT&T"],
  [/tencent/i, "Tencent"],
  [/alibaba|aliyun/i, "Alibaba"],
  [/huawei/i, "Huawei Cloud"],
  [/amazon/i, "Amazon Web Services"],
  [/microsoft/i, "Microsoft"],
  [/google(?!.*fiber)/i, "Google"],
  [/digitalocean/i, "DigitalOcean"],
];

/** "COMCAST-7922 - Comcast Cable Communications, LLC, US" → "Comcast" */
export function tidyNetworkName(raw: string): string {
  const familiar = FAMILIAR.find(([re]) => re.test(raw));
  if (familiar) return familiar[1];
  const name = raw
    .replace(/,\s*[A-Z]{2}$/, "")
    .replace(/^\S+\s+-\s+/, "")
    .replace(/\s+-\s+([A-Z ]+)$/, "")
    .replace(/[,\s]+(LLC|L\.L\.C\.?|Inc\.?|Ltd\.?|Co\.,? Ltd\.?|Corp\.?|Corporation|GmbH|B\.?V\.?|S\.?A\.?S?|Pty Ltd|Limited)\.?$/i, "")
    .trim();
  return (name || raw).slice(0, 80);
}

/** The network's name, or null if the lookup fails. Never throws. */
export async function networkName(ip: string): Promise<string | null> {
  const query = lookupName(ip);
  if (!query) return null;
  try {
    // "7922 | 73.0.0.0/8 | US | arin | 2005-04-19"; the first number is the network that announces it.
    const asn = (await resolver.resolveTxt(query))[0]?.join("").split("|")[0].trim().split(" ")[0];
    if (!asn || !/^\d+$/.test(asn)) return null;
    const known = names.get(asn);
    if (known) return known;
    const parts = (await resolver.resolveTxt(`AS${asn}.asn.cymru.com`))[0]?.join("").split("|");
    const raw = parts?.slice(4).join("|").trim();
    if (!raw) return null;
    const name = tidyNetworkName(raw);
    names.set(asn, name);
    return name;
  } catch {
    return null;
  }
}
