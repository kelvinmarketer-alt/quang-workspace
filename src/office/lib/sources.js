// Các loại nguồn số marketing gắn được cho 1 thương hiệu (trang Kết nối + Báo cáo thương hiệu → Nguồn số). [kind, nhãn, tải danh sách có sẵn]
import { supabase } from "./supabase.js";

export const SRC_KINDS = [
  ["fb_ads", "Quảng cáo Facebook", async () => (await supabase.from("office_fb_ads").select("account_id,name").order("name")).data?.map((x) => ({ id: x.account_id, name: x.name })) || []],
  ["gads", "Google Ads", async () => (await supabase.from("qws_gads_accounts").select("customer_id,name").order("name")).data?.map((x) => ({ id: x.customer_id, name: x.name || x.customer_id })) || []],
  ["fb_page", "Fanpage", async () => (await supabase.from("office_fb_pages").select("page_id,name").order("name")).data?.map((x) => ({ id: x.page_id, name: x.name })) || []],
  ["ig", "Instagram", async () => (await supabase.from("office_fb_pages").select("ig_id,ig_username,name").not("ig_id", "is", null).order("name")).data?.map((x) => ({ id: x.ig_id, name: `@${x.ig_username} · ${x.name}` })) || []],
  ["gsc", "Google tìm kiếm (Search Console)", async () => (await supabase.from("office_google_props").select("prop_id,name").eq("kind", "gsc").order("name")).data?.map((x) => ({ id: x.prop_id, name: x.name })) || []],
  ["ga4", "Website (GA4)", async () => (await supabase.from("office_google_props").select("prop_id,name,extra").eq("kind", "ga4").order("name")).data?.map((x) => ({ id: x.prop_id, name: `${x.name}${x.extra?.account ? ` · ${x.extra.account}` : ""}` })) || []],
  ["yt", "YouTube", async () => (await supabase.from("office_youtube").select("channel_id,title")).data?.map((x) => ({ id: x.channel_id, name: x.title })) || []],
  ["pancake", "Tin nhắn (Pancake)", async () => (await supabase.from("office_pancake_pages").select("page_id,name").eq("active", true)).data?.map((x) => ({ id: x.page_id, name: x.name })) || []],
];
