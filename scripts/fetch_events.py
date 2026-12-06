#!/usr/bin/env python3
"""
Fetch upcoming real-world dating / encounter events in Japan from 9 public,
robots.txt-compliant sources and write normalized JSON to dist/data/events.json.

Zero external dependencies (Python 3 standard library only).
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import hashlib
import html
import json
import math
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

JST = dt.timezone(dt.timedelta(hours=9))
USER_AGENT = "Mozilla/5.0 (compatible; DeaiRadarBot/1.0; +https://matching.hisator-notebook.com/)"

# ---------------------------------------------------------------------------
# All 47 Japanese prefectures: (short, full, slug, lat, lng)
# ---------------------------------------------------------------------------
PREFECTURES: list[tuple[str, str, str, float, float]] = [
    ("北海道", "北海道", "hokkaido", 43.0686, 141.3508),
    ("青森", "青森県", "aomori", 40.8244, 140.7400),
    ("岩手", "岩手県", "iwate", 39.7020, 141.1545),
    ("宮城", "宮城県", "miyagi", 38.2601, 140.8824),
    ("秋田", "秋田県", "akita", 39.7186, 140.1024),
    ("山形", "山形県", "yamagata", 38.2486, 140.3275),
    ("福島", "福島県", "fukushima", 37.7542, 140.4592),
    ("茨城", "茨城県", "ibaraki", 36.3708, 140.4760),
    ("栃木", "栃木県", "tochigi", 36.5590, 139.8984),
    ("群馬", "群馬県", "gunma", 36.3229, 139.0129),
    ("埼玉", "埼玉県", "saitama", 35.9063, 139.6240),
    ("千葉", "千葉県", "chiba", 35.6131, 140.1134),
    ("東京", "東京都", "tokyo", 35.6812, 139.7671),
    ("神奈川", "神奈川県", "kanagawa", 35.4658, 139.6223),
    ("新潟", "新潟県", "niigata", 37.9122, 139.0616),
    ("富山", "富山県", "toyama", 36.7016, 137.2133),
    ("石川", "石川県", "ishikawa", 36.5781, 136.6480),
    ("福井", "福井県", "fukui", 36.0619, 136.2235),
    ("山梨", "山梨県", "yamanashi", 35.6672, 138.5689),
    ("長野", "長野県", "nagano", 36.6431, 138.1887),
    ("岐阜", "岐阜県", "gifu", 35.4095, 136.7566),
    ("静岡", "静岡県", "shizuoka", 34.9717, 138.3891),
    ("愛知", "愛知県", "aichi", 35.1709, 136.8815),
    ("三重", "三重県", "mie", 34.7341, 136.5105),
    ("滋賀", "滋賀県", "shiga", 35.0226, 135.9612),
    ("京都", "京都府", "kyoto", 35.0037, 135.7595),
    ("大阪", "大阪府", "osaka", 34.7025, 135.4959),
    ("兵庫", "兵庫県", "hyogo", 34.6933, 135.1955),
    ("奈良", "奈良県", "nara", 34.6808, 135.8194),
    ("和歌山", "和歌山県", "wakayama", 34.2323, 135.1917),
    ("鳥取", "鳥取県", "tottori", 35.4938, 134.2260),
    ("島根", "島根県", "shimane", 35.4641, 133.0637),
    ("岡山", "岡山県", "okayama", 34.6665, 133.9185),
    ("広島", "広島県", "hiroshima", 34.3946, 132.4573),
    ("山口", "山口県", "yamaguchi", 34.1731, 131.4807),
    ("徳島", "徳島県", "tokushima", 34.0746, 134.5514),
    ("香川", "香川県", "kagawa", 34.3507, 134.0466),
    ("愛媛", "愛媛県", "ehime", 33.8400, 132.7515),
    ("高知", "高知県", "kochi", 33.5670, 133.5435),
    ("福岡", "福岡県", "fukuoka", 33.5902, 130.4017),
    ("佐賀", "佐賀県", "saga", 33.2643, 130.2974),
    ("長崎", "長崎県", "nagasaki", 32.7525, 129.8705),
    ("熊本", "熊本県", "kumamoto", 32.8025, 130.7079),
    ("大分", "大分県", "oita", 33.2327, 131.6067),
    ("宮崎", "宮崎県", "miyazaki", 31.9158, 131.4317),
    ("鹿児島", "鹿児島県", "kagoshima", 31.5838, 130.5416),
    ("沖縄", "沖縄県", "okinawa", 26.2145, 127.6792),
]

PREF_BY_SHORT = {p[0]: p for p in PREFECTURES}
PREF_BY_FULL = {p[1]: p for p in PREFECTURES}
PREF_BY_SLUG = {p[2]: p for p in PREFECTURES}

# ---------------------------------------------------------------------------
# Major cities, wards, stations & districts: (keyword, pref_short, label, lat, lng)
# Ordered / matched by longest keyword first inside the detected prefecture.
# ---------------------------------------------------------------------------
PLACES: list[tuple[str, str, str, float, float]] = [
    # Tokyo
    ("西新宿", "東京", "新宿", 35.6905, 139.6948),
    ("歌舞伎町", "東京", "新宿", 35.6940, 139.7034),
    ("新宿", "東京", "新宿", 35.6909, 139.7003),
    ("道玄坂", "東京", "渋谷", 35.6584, 139.6968),
    ("宇田川", "東京", "渋谷", 35.6619, 139.6986),
    ("渋谷", "東京", "渋谷", 35.6580, 139.7016),
    ("東池袋", "東京", "池袋", 35.7294, 139.7185),
    ("西池袋", "東京", "池袋", 35.7305, 139.7072),
    ("池袋", "東京", "池袋", 35.7295, 139.7109),
    ("東銀座", "東京", "銀座", 35.6696, 139.7675),
    ("銀座", "東京", "銀座", 35.6717, 139.7650),
    ("有楽町", "東京", "有楽町", 35.6749, 139.7629),
    ("日比谷", "東京", "有楽町", 35.6742, 139.7595),
    ("八重洲", "東京", "東京駅", 35.6808, 139.7706),
    ("丸の内", "東京", "東京駅", 35.6814, 139.7647),
    ("大手町", "東京", "大手町", 35.6867, 139.7660),
    ("日本橋", "東京", "日本橋", 35.6825, 139.7745),
    ("京橋", "東京", "京橋", 35.6769, 139.7701),
    ("恵比寿", "東京", "恵比寿", 35.6467, 139.7101),
    ("代官山", "東京", "代官山", 35.6481, 139.7031),
    ("中目黒", "東京", "中目黒", 35.6443, 139.6991),
    ("目黒", "東京", "目黒", 35.6339, 139.7158),
    ("表参道", "東京", "表参道", 35.6652, 139.7125),
    ("原宿", "東京", "原宿", 35.6702, 139.7027),
    ("青山", "東京", "青山", 35.6728, 139.7242),
    ("六本木", "東京", "六本木", 35.6628, 139.7314),
    ("麻布十番", "東京", "麻布十番", 35.6547, 139.7367),
    ("麻布", "東京", "麻布", 35.6565, 139.7350),
    ("赤坂", "東京", "赤坂", 35.6723, 139.7363),
    ("新橋", "東京", "新橋", 35.6664, 139.7583),
    ("汐留", "東京", "汐留", 35.6632, 139.7604),
    ("浜松町", "東京", "浜松町", 35.6556, 139.7571),
    ("田町", "東京", "田町", 35.6457, 139.7476),
    ("品川", "東京", "品川", 35.6285, 139.7388),
    ("五反田", "東京", "五反田", 35.6264, 139.7234),
    ("大崎", "東京", "大崎", 35.6197, 139.7286),
    ("大井町", "東京", "大井町", 35.6061, 139.7349),
    ("蒲田", "東京", "蒲田", 35.5625, 139.7161),
    ("上野", "東京", "上野", 35.7141, 139.7774),
    ("御徒町", "東京", "上野", 35.7074, 139.7747),
    ("秋葉原", "東京", "秋葉原", 35.6984, 139.7731),
    ("神田", "東京", "神田", 35.6917, 139.7709),
    ("御茶ノ水", "東京", "御茶ノ水", 35.6998, 139.7652),
    ("水道橋", "東京", "水道橋", 35.7021, 139.7536),
    ("飯田橋", "東京", "飯田橋", 35.7021, 139.7449),
    ("神楽坂", "東京", "神楽坂", 35.7037, 139.7385),
    ("四谷", "東京", "四谷", 35.6860, 139.7302),
    ("四ツ谷", "東京", "四谷", 35.6860, 139.7302),
    ("市ヶ谷", "東京", "市ヶ谷", 35.6912, 139.7357),
    ("新大久保", "東京", "新大久保", 35.7013, 139.7000),
    ("高田馬場", "東京", "高田馬場", 35.7123, 139.7038),
    ("大塚", "東京", "大塚", 35.7314, 139.7286),
    ("巣鴨", "東京", "巣鴨", 35.7335, 139.7393),
    ("赤羽", "東京", "赤羽", 35.7777, 139.7210),
    ("浅草", "東京", "浅草", 35.7120, 139.7982),
    ("押上", "東京", "押上", 35.7107, 139.8133),
    ("錦糸町", "東京", "錦糸町", 35.6968, 139.8144),
    ("両国", "東京", "両国", 35.6958, 139.7931),
    ("門前仲町", "東京", "門前仲町", 35.6720, 139.7957),
    ("豊洲", "東京", "豊洲", 35.6550, 139.7962),
    ("お台場", "東京", "お台場", 35.6267, 139.7768),
    ("北千住", "東京", "北千住", 35.7497, 139.8049),
    ("自由が丘", "東京", "自由が丘", 35.6073, 139.6686),
    ("二子玉川", "東京", "二子玉川", 35.6115, 139.6268),
    ("三軒茶屋", "東京", "三軒茶屋", 35.6436, 139.6713),
    ("下北沢", "東京", "下北沢", 35.6613, 139.6680),
    ("中野", "東京", "中野", 35.7058, 139.6658),
    ("高円寺", "東京", "高円寺", 35.7053, 139.6497),
    ("荻窪", "東京", "荻窪", 35.7045, 139.6201),
    ("吉祥寺", "東京", "吉祥寺", 35.7031, 139.5798),
    ("三鷹", "東京", "三鷹", 35.7027, 139.5608),
    ("国分寺", "東京", "国分寺", 35.7002, 139.4803),
    ("立川", "東京", "立川", 35.6980, 139.4138),
    ("八王子", "東京", "八王子", 35.6556, 139.3389),
    ("町田", "東京", "町田", 35.5422, 139.4455),
    ("府中", "東京", "府中", 35.6722, 139.4804),
    ("調布", "東京", "調布", 35.6518, 139.5446),
    ("日野", "東京", "日野", 35.6790, 139.3941),
    ("福生", "東京", "福生", 35.7423, 139.3278),
    ("葛西", "東京", "葛西", 35.6636, 139.8732),
    ("平井", "東京", "平井", 35.7064, 139.8425),
    ("三ノ輪", "東京", "三ノ輪", 35.7297, 139.7913),
    ("港区", "東京", "港区", 35.6581, 139.7516),
    ("中央区", "東京", "中央区", 35.6706, 139.7720),
    ("千代田区", "東京", "千代田区", 35.6940, 139.7536),
    ("豊島区", "東京", "池袋", 35.7295, 139.7109),
    ("世田谷区", "東京", "世田谷", 35.6466, 139.6532),
    ("江東区", "東京", "江東区", 35.6729, 139.8174),
    ("台東区", "東京", "上野", 35.7126, 139.7800),
    ("墨田区", "東京", "錦糸町", 35.7107, 139.8015),
    ("品川区", "東京", "品川", 35.6092, 139.7302),
    ("目黒区", "東京", "中目黒", 35.6415, 139.6982),
    ("大田区", "東京", "蒲田", 35.5613, 139.7160),
    ("文京区", "東京", "文京区", 35.7081, 139.7522),
    ("足立区", "東京", "北千住", 35.7750, 139.8045),
    ("江戸川区", "東京", "江戸川", 35.7066, 139.8683),
    # Kanagawa
    ("みなとみらい", "神奈川", "みなとみらい", 35.4565, 139.6326),
    ("桜木町", "神奈川", "桜木町", 35.4508, 139.6312),
    ("関内", "神奈川", "関内", 35.4438, 139.6369),
    ("元町", "神奈川", "横浜", 35.4410, 139.6494),
    ("新横浜", "神奈川", "新横浜", 35.5075, 139.6176),
    ("横浜", "神奈川", "横浜", 35.4658, 139.6223),
    ("武蔵小杉", "神奈川", "武蔵小杉", 35.5764, 139.6596),
    ("溝の口", "神奈川", "溝の口", 35.5999, 139.6104),
    ("川崎", "神奈川", "川崎", 35.5314, 139.6969),
    ("鎌倉", "神奈川", "鎌倉", 35.3190, 139.5504),
    ("藤沢", "神奈川", "藤沢", 35.3388, 139.4876),
    ("江ノ島", "神奈川", "江ノ島", 35.3088, 139.4875),
    ("茅ヶ崎", "神奈川", "茅ヶ崎", 35.3303, 139.4067),
    ("平塚", "神奈川", "平塚", 35.3275, 139.3497),
    ("小田原", "神奈川", "小田原", 35.2562, 139.1558),
    ("本厚木", "神奈川", "厚木", 35.4394, 139.3642),
    ("厚木", "神奈川", "厚木", 35.4394, 139.3642),
    ("海老名", "神奈川", "海老名", 35.4535, 139.3905),
    ("相模大野", "神奈川", "相模原", 35.5322, 139.4378),
    ("橋本", "神奈川", "相模原", 35.5948, 139.3450),
    ("相模原", "神奈川", "相模原", 35.5815, 139.3709),
    ("横須賀", "神奈川", "横須賀", 35.2814, 139.6722),
    # Saitama
    ("大宮", "埼玉", "大宮", 35.9063, 139.6240),
    ("浦和", "埼玉", "浦和", 35.8588, 139.6573),
    ("さいたま新都心", "埼玉", "さいたま新都心", 35.8940, 139.6339),
    ("さいたま", "埼玉", "大宮", 35.9063, 139.6240),
    ("川口", "埼玉", "川口", 35.8016, 139.7176),
    ("川越", "埼玉", "川越", 35.9069, 139.4829),
    ("所沢", "埼玉", "所沢", 35.7867, 139.4733),
    ("熊谷", "埼玉", "熊谷", 36.1397, 139.3898),
    ("越谷", "埼玉", "越谷", 35.8878, 139.7857),
    ("春日部", "埼玉", "春日部", 35.9799, 139.7524),
    ("草加", "埼玉", "草加", 35.8285, 139.8035),
    # Chiba
    ("海浜幕張", "千葉", "幕張", 35.6484, 140.0419),
    ("幕張", "千葉", "幕張", 35.6500, 140.0420),
    ("千葉", "千葉", "千葉", 35.6131, 140.1134),
    ("船橋", "千葉", "船橋", 35.7016, 139.9854),
    ("津田沼", "千葉", "津田沼", 35.6913, 140.0203),
    ("柏", "千葉", "柏", 35.8622, 139.9708),
    ("松戸", "千葉", "松戸", 35.7844, 139.9007),
    ("市川", "千葉", "市川", 35.7290, 139.9081),
    ("浦安", "千葉", "浦安", 35.6659, 139.8931),
    ("舞浜", "千葉", "舞浜", 35.6362, 139.8837),
    ("成田", "千葉", "成田", 35.7779, 140.3136),
    ("木更津", "千葉", "木更津", 35.3814, 139.9261),
    # North Kanto
    ("つくば", "茨城", "つくば", 36.0825, 140.1117),
    ("水戸", "茨城", "水戸", 36.3708, 140.4760),
    ("土浦", "茨城", "土浦", 36.0789, 140.2058),
    ("日立", "茨城", "日立", 36.5906, 140.6626),
    ("宇都宮", "栃木", "宇都宮", 36.5590, 139.8984),
    ("小山", "栃木", "小山", 36.3130, 139.8065),
    ("高崎", "群馬", "高崎", 36.3225, 139.0128),
    ("前橋", "群馬", "前橋", 36.3834, 139.0731),
    ("太田", "群馬", "太田", 36.2943, 139.3792),
    # Osaka
    ("梅田", "大阪", "梅田", 34.7025, 135.4959),
    ("北新地", "大阪", "梅田", 34.6980, 135.4969),
    ("茶屋町", "大阪", "梅田", 34.7064, 135.4988),
    ("大阪駅", "大阪", "梅田", 34.7025, 135.4959),
    ("新大阪", "大阪", "新大阪", 34.7335, 135.5003),
    ("難波", "大阪", "難波", 34.6659, 135.5013),
    ("なんば", "大阪", "難波", 34.6659, 135.5013),
    ("心斎橋", "大阪", "心斎橋", 34.6751, 135.5002),
    ("道頓堀", "大阪", "難波", 34.6687, 135.5013),
    ("堀江", "大阪", "心斎橋", 34.6731, 135.4946),
    ("本町", "大阪", "本町", 34.6820, 135.5006),
    ("淀屋橋", "大阪", "淀屋橋", 34.6924, 135.5012),
    ("天王寺", "大阪", "天王寺", 34.6475, 135.5135),
    ("阿倍野", "大阪", "天王寺", 34.6458, 135.5139),
    ("京橋", "大阪", "京橋", 34.6966, 135.5341),
    ("十三", "大阪", "十三", 34.7200, 135.4819),
    ("江坂", "大阪", "江坂", 34.7586, 135.4970),
    ("吹田", "大阪", "吹田", 34.7623, 135.5240),
    ("豊中", "大阪", "豊中", 34.7873, 135.4614),
    ("堺", "大阪", "堺", 34.5733, 135.4830),
    ("高槻", "大阪", "高槻", 34.8515, 135.6177),
    ("枚方", "大阪", "枚方", 34.8165, 135.6494),
    ("東大阪", "大阪", "東大阪", 34.6793, 135.6009),
    ("泉佐野", "大阪", "泉佐野", 34.4097, 135.3177),
    ("長居", "大阪", "長居", 34.6095, 135.5133),
    ("北区", "大阪", "梅田", 34.7055, 135.5015),
    ("中央区", "大阪", "心斎橋", 34.6812, 135.5092),
    # Kyoto
    ("四条", "京都", "四条烏丸", 35.0037, 135.7595),
    ("烏丸", "京都", "四条烏丸", 35.0037, 135.7595),
    ("河原町", "京都", "河原町", 35.0038, 135.7689),
    ("祇園", "京都", "祇園", 35.0037, 135.7756),
    ("三条", "京都", "三条", 35.0090, 135.7722),
    ("京都駅", "京都", "京都駅", 34.9858, 135.7588),
    ("京都", "京都", "京都", 35.0037, 135.7595),
    # Hyogo
    ("三宮", "兵庫", "神戸三宮", 34.6933, 135.1955),
    ("三ノ宮", "兵庫", "神戸三宮", 34.6946, 135.1950),
    ("元町", "兵庫", "神戸元町", 34.6895, 135.1875),
    ("神戸", "兵庫", "神戸三宮", 34.6933, 135.1955),
    ("姫路", "兵庫", "姫路", 34.8271, 134.6908),
    ("西宮", "兵庫", "西宮", 34.7376, 135.3414),
    ("尼崎", "兵庫", "尼崎", 34.7318, 135.4322),
    ("明石", "兵庫", "明石", 34.6491, 134.9927),
    ("加古川", "兵庫", "加古川", 34.7676, 134.8396),
    # Other Kansai
    ("草津", "滋賀", "草津", 35.0226, 135.9612),
    ("大津", "滋賀", "大津", 35.0038, 135.8648),
    ("彦根", "滋賀", "彦根", 35.2725, 136.2633),
    ("橿原", "奈良", "橿原", 34.5094, 135.7929),
    ("奈良", "奈良", "奈良", 34.6808, 135.8194),
    ("和歌山", "和歌山", "和歌山", 34.2323, 135.1917),
    # Aichi & Tokai
    ("名駅", "愛知", "名古屋", 35.1709, 136.8815),
    ("名古屋駅", "愛知", "名古屋", 35.1709, 136.8815),
    ("栄", "愛知", "栄", 35.1699, 136.9082),
    ("錦", "愛知", "栄", 35.1707, 136.9022),
    ("伏見", "愛知", "伏見", 35.1693, 136.8974),
    ("丸の内", "愛知", "丸の内", 35.1749, 136.8975),
    ("矢場町", "愛知", "栄", 35.1636, 136.9084),
    ("大須", "愛知", "大須", 35.1592, 136.9028),
    ("金山", "愛知", "金山", 35.1430, 136.9008),
    ("千種", "愛知", "千種", 35.1703, 136.9308),
    ("今池", "愛知", "今池", 35.1699, 136.9371),
    ("名古屋", "愛知", "名古屋", 35.1709, 136.8815),
    ("岡崎", "愛知", "岡崎", 34.9554, 137.1743),
    ("豊橋", "愛知", "豊橋", 34.7629, 137.3819),
    ("豊田", "愛知", "豊田", 35.0875, 137.1563),
    ("一宮", "愛知", "一宮", 35.3037, 136.7972),
    ("刈谷", "愛知", "刈谷", 34.9912, 137.0085),
    ("浜松", "静岡", "浜松", 34.7038, 137.7347),
    ("静岡", "静岡", "静岡", 34.9717, 138.3891),
    ("沼津", "静岡", "沼津", 35.1032, 138.8598),
    ("三島", "静岡", "三島", 35.1264, 138.9110),
    ("富士", "静岡", "富士", 35.1514, 138.6512),
    ("岐阜", "岐阜", "岐阜", 35.4095, 136.7566),
    ("大垣", "岐阜", "大垣", 35.3669, 136.6177),
    ("四日市", "三重", "四日市", 34.9672, 136.6184),
    ("津", "三重", "津", 34.7341, 136.5105),
    ("鈴鹿", "三重", "鈴鹿", 34.8825, 136.5844),
    ("伊勢", "三重", "伊勢", 34.4914, 136.7097),
    # Hokkaido & Tohoku
    ("大通", "北海道", "札幌", 43.0604, 141.3544),
    ("すすきの", "北海道", "札幌", 43.0554, 141.3534),
    ("札幌", "北海道", "札幌", 43.0686, 141.3508),
    ("旭川", "北海道", "旭川", 43.7627, 142.3586),
    ("函館", "北海道", "函館", 41.7737, 140.7264),
    ("帯広", "北海道", "帯広", 42.9180, 143.2020),
    ("釧路", "北海道", "釧路", 42.9906, 144.3820),
    ("苫小牧", "北海道", "苫小牧", 42.6395, 141.5966),
    ("小樽", "北海道", "小樽", 43.1977, 140.9937),
    ("北見", "北海道", "北見", 43.8037, 143.8975),
    ("千歳", "北海道", "千歳", 42.8280, 141.6525),
    ("仙台", "宮城", "仙台", 38.2601, 140.8824),
    ("国分町", "宮城", "仙台", 38.2627, 140.8693),
    ("青森", "青森", "青森", 40.8288, 140.7349),
    ("弘前", "青森", "弘前", 40.5990, 140.4849),
    ("八戸", "青森", "八戸", 40.5091, 141.4310),
    ("盛岡", "岩手", "盛岡", 39.7016, 141.1365),
    ("秋田", "秋田", "秋田", 39.7170, 140.1297),
    ("山形", "山形", "山形", 38.2486, 140.3275),
    ("郡山", "福島", "郡山", 37.3982, 140.3885),
    ("いわき", "福島", "いわき", 37.0582, 140.8923),
    ("福島", "福島", "福島", 37.7542, 140.4592),
    # Hokuriku & Koshinetsu
    ("新潟", "新潟", "新潟", 37.9122, 139.0616),
    ("長岡", "新潟", "長岡", 37.4479, 138.8539),
    ("富山", "富山", "富山", 36.7016, 137.2133),
    ("高岡", "富山", "高岡", 36.7417, 137.0150),
    ("金沢", "石川", "金沢", 36.5781, 136.6480),
    ("片町", "石川", "金沢", 36.5597, 136.6522),
    ("福井", "福井", "福井", 36.0619, 136.2235),
    ("甲府", "山梨", "甲府", 35.6672, 138.5689),
    ("長野", "長野", "長野", 36.6431, 138.1887),
    ("松本", "長野", "松本", 36.2309, 137.9644),
    ("上田", "長野", "上田", 36.3965, 138.2496),
    # Chugoku & Shikoku
    ("紙屋町", "広島", "広島", 34.3955, 132.4567),
    ("八丁堀", "広島", "広島", 34.3941, 132.4638),
    ("広島", "広島", "広島", 34.3977, 132.4754),
    ("福山", "広島", "福山", 34.4892, 133.3614),
    ("岡山", "岡山", "岡山", 34.6665, 133.9185),
    ("倉敷", "岡山", "倉敷", 34.6020, 133.7654),
    ("津山", "岡山", "津山", 35.0558, 134.0020),
    ("鳥取", "鳥取", "鳥取", 35.4938, 134.2260),
    ("米子", "鳥取", "米子", 35.4234, 133.3371),
    ("松江", "島根", "松江", 35.4641, 133.0637),
    ("出雲", "島根", "出雲", 35.3610, 132.7568),
    ("下関", "山口", "下関", 33.9506, 130.9225),
    ("山口", "山口", "山口", 34.1731, 131.4807),
    ("防府", "山口", "防府", 34.0531, 131.5698),
    ("徳山", "山口", "周南", 34.0512, 131.8027),
    ("徳島", "徳島", "徳島", 34.0746, 134.5514),
    ("高松", "香川", "高松", 34.3507, 134.0466),
    ("松山", "愛媛", "松山", 33.8400, 132.7515),
    ("今治", "愛媛", "今治", 34.0645, 132.9935),
    ("高知", "高知", "高知", 33.5670, 133.5435),
    # Kyushu & Okinawa
    ("天神", "福岡", "天神", 33.5914, 130.3989),
    ("大名", "福岡", "天神", 33.5887, 130.3948),
    ("中洲", "福岡", "中洲", 33.5930, 130.4059),
    ("博多", "福岡", "博多", 33.5900, 130.4207),
    ("小倉", "福岡", "北九州・小倉", 33.8868, 130.8825),
    ("北九州", "福岡", "北九州", 33.8868, 130.8825),
    ("久留米", "福岡", "久留米", 33.3198, 130.5015),
    ("福岡", "福岡", "福岡", 33.5902, 130.4017),
    ("佐賀", "佐賀", "佐賀", 33.2643, 130.2974),
    ("佐世保", "長崎", "佐世保", 33.1642, 129.7259),
    ("長崎", "長崎", "長崎", 32.7525, 129.8705),
    ("下通", "熊本", "熊本", 32.8017, 130.7082),
    ("熊本", "熊本", "熊本", 32.8025, 130.7079),
    ("大分", "大分", "大分", 33.2327, 131.6067),
    ("宮崎", "宮崎", "宮崎", 31.9158, 131.4317),
    ("天文館", "鹿児島", "鹿児島", 31.5908, 130.5546),
    ("鹿児島", "鹿児島", "鹿児島", 31.5838, 130.5416),
    ("那覇", "沖縄", "那覇", 26.2145, 127.6792),
    ("国際通り", "沖縄", "那覇", 26.2155, 127.6845),
    ("沖縄市", "沖縄", "沖縄市", 26.3344, 127.8056),
    ("北谷", "沖縄", "北谷", 26.3168, 127.7573),
]

PLACES_BY_PREF: dict[str, list[tuple[str, str, str, float, float]]] = {}
for _pl in PLACES:
    PLACES_BY_PREF.setdefault(_pl[1], []).append(_pl)
for _k in PLACES_BY_PREF:
    PLACES_BY_PREF[_k].sort(key=lambda x: len(x[0]), reverse=True)
PLACES_SORTED_ALL = sorted(PLACES, key=lambda x: len(x[0]), reverse=True)

# Fiore Party active prefecture pages
FIORE_PREF_SLUGS = [
    "hokkaido", "miyagi", "tokyo", "chiba", "aichi",
    "shiga", "kyoto", "osaka", "hyogo", "okayama",
    "kagawa", "fukuoka", "oita",
]

# Kokuchpro regional pages (cover all of Japan cleanly in 10 requests)
KOKUCHPRO_PAGES = [
    "https://www.kokuchpro.com/s/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E5%8C%97%E6%B5%B7%E9%81%93/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E6%9D%B1%E5%8C%97/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E9%96%A2%E6%9D%B1/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E4%B8%AD%E9%83%A8/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E8%BF%91%E7%95%BF/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E4%B8%AD%E5%9B%BD/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E5%9B%9B%E5%9B%BD/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E4%B9%9D%E5%B7%9E/g-8/gs-804/",
    "https://www.kokuchpro.com/s/area-%E6%B2%96%E7%B8%84/g-8/gs-804/",
]

# Exclude non-single, online-only, or non-event consultation/fortune-telling entries
EXCLUDE_PATTERNS = re.compile(
    r"(既婚者|既婚限定|既婚OK|既婚ok|セカンドパートナー|オンライン|Zoom|ZOOM|zoom|"
    r"Web開催|WEB開催|リモート開催|無料相談|個別相談|婚活相談会|相談会|個別セミナー|"
    r"占い|占星術|タロット|九星気学|霊視|事業者向け|経営者・CXO|ビジネス交流会|"
    r"異業種交流会|副業セミナー|不動産投資|恋愛コミュニケーションセミナー|"
    r"薄毛も婚活も|ポリアモリー)",
    re.I,
)

SOURCE_META = {
    "machicon": {"id": "machicon", "name": "街コンジャパン", "url": "https://machicon.jp/"},
    "omikale": {"id": "omikale", "name": "オミカレ", "url": "https://party-calendar.net/"},
    "fiore": {"id": "fiore", "name": "フィオーレパーティー", "url": "https://www.fiore-party.com/"},
    "otocon": {"id": "otocon", "name": "OTOCON", "url": "https://www.otocon.jp/"},
    "chaneclaire": {"id": "chaneclaire", "name": "シャンクレール", "url": "https://www.2400.co.jp/"},
    "rooters": {"id": "rooters", "name": "Rooters", "url": "https://www.team-rooters.com/"},
    "evenz": {"id": "evenz", "name": "e-venz", "url": "https://e-venz.com/"},
    "kokuchpro": {"id": "kokuchpro", "name": "こくちーずプロ", "url": "https://www.kokuchpro.com/"},
    "tunagate": {"id": "tunagate", "name": "つなげーと", "url": "https://tunagate.com/"},
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def fetch_text(url: str, timeout: int = 14) -> str | None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.5",
        },
    )
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as exc:
            if exc.code in (404, 410, 403):
                return None
            if attempt == 0:
                time.sleep(0.8)
        except Exception:
            if attempt == 0:
                time.sleep(0.8)
    return None


def strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def clean_title(text: str) -> str:
    t = html.unescape(text or "")
    t = re.sub(r"\s+", " ", t).strip()
    if len(t) > 110:
        t = t[:109].rstrip() + "…"
    return t


def clean_desc(text: str, limit: int = 160) -> str:
    if not text:
        return ""
    t = html.unescape(text)
    # Remove boilerplate blocks often appended by portals
    t = re.split(r"(?:■\s*注意事項|■\s*キャンセル|■\s*持ち物|※こちらのイベントは)", t)[0]
    t = re.sub(r"\s+", " ", t).strip()
    if len(t) > limit:
        t = t[: limit - 1].rstrip() + "…"
    return t


# 公開する説明文の上限 (各サイトの紹介文を転載しない。 主催者名など事実の短い文だけを出す)
PUBLIC_DESC_LIMIT = 60


def public_desc(text: str) -> str:
    t = re.sub(r"\s+", " ", html.unescape(text or "")).strip()
    if len(t) > PUBLIC_DESC_LIMIT:
        t = t[: PUBLIC_DESC_LIMIT - 1].rstrip() + "…"
    return t


def parse_json_ld_events(html_body: str) -> list[dict[str, Any]]:
    blocks = re.findall(
        r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        html_body,
        re.S | re.I,
    )
    out: list[dict[str, Any]] = []
    for raw in blocks:
        raw = raw.strip()
        if not raw:
            continue
        obj = None
        try:
            obj = json.loads(raw, strict=False)
        except Exception:
            # Remove stray unescaped control characters if any
            cleaned = re.sub(r"[\x00-\x1f]", " ", raw)
            try:
                obj = json.loads(cleaned, strict=False)
            except Exception:
                continue
        stack = obj if isinstance(obj, list) else [obj]
        while stack:
            item = stack.pop(0)
            if not isinstance(item, dict):
                continue
            if "@graph" in item and isinstance(item["@graph"], list):
                stack.extend(item["@graph"])
            t = item.get("@type")
            types = t if isinstance(t, list) else [t]
            if any(x in ("Event", "SocialEvent") for x in types):
                out.append(item)
            elif "ItemList" in types and isinstance(item.get("itemListElement"), list):
                for el in item["itemListElement"]:
                    if isinstance(el, dict):
                        stack.append(el.get("item", el))
    return out


def parse_iso_jst(raw: str | None) -> dt.datetime | None:
    if not raw:
        return None
    s = str(raw).strip()
    # Handle "2026/12/04 14:00:00"
    m = re.match(r"^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?", s)
    if m and "+" not in s and "Z" not in s:
        y, mo, d, h, mi, sec = (int(x or 0) for x in m.groups())
        try:
            return dt.datetime(y, mo, d, h, mi, sec, tzinfo=JST)
        except ValueError:
            return None
    # Normalize +0900 -> +09:00 and strip milliseconds if needed
    s = re.sub(r"([+-]\d{2})(\d{2})$", r"\1:\2", s)
    s = re.sub(r"Z$", "+00:00", s)
    try:
        parsed = dt.datetime.fromisoformat(s)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=JST)
        return parsed.astimezone(JST)
    except ValueError:
        return None


def resolve_md_jst(month: int, day: int, hour: int, minute: int, now: dt.datetime) -> dt.datetime | None:
    year = now.year
    if month < now.month - 1:
        year += 1
    try:
        cand = dt.datetime(year, month, day, hour, minute, tzinfo=JST)
    except ValueError:
        return None
    if cand < now - dt.timedelta(days=45):
        try:
            cand = dt.datetime(year + 1, month, day, hour, minute, tzinfo=JST)
        except ValueError:
            return None
    return cand


def parse_int_price(val: Any) -> int | None:
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        n = int(round(val))
        return n if 0 <= n <= 100000 else None
    s = re.sub(r"[,，円¥￥\s]", "", str(val))
    m = re.search(r"(\d+)", s)
    if not m:
        return None
    n = int(m.group(1))
    return n if 0 <= n <= 100000 else None


def extract_prices_from_offers(offers: Any, order_male_first: bool = False) -> tuple[int | None, int | None]:
    if isinstance(offers, dict):
        offers = [offers]
    if not isinstance(offers, list):
        return None, None
    male_prices: list[int] = []
    female_prices: list[int] = []
    unlabeled: list[int] = []
    for off in offers:
        if not isinstance(off, dict):
            continue
        p = parse_int_price(off.get("price"))
        if p is None:
            continue
        name = str(off.get("name") or "")
        if "男性" in name or "男" == name:
            male_prices.append(p)
        elif "女性" in name or "女" == name:
            female_prices.append(p)
        else:
            unlabeled.append(p)
    pm = min(male_prices) if male_prices else None
    pf = min(female_prices) if female_prices else None
    if pm is None and pf is None and unlabeled:
        if order_male_first and len(unlabeled) >= 2:
            pm, pf = unlabeled[0], unlabeled[1]
        elif len(unlabeled) == 1:
            pm = pf = unlabeled[0]
        else:
            # Usually male price >= female price when two unlabeled prices exist
            pm, pf = max(unlabeled), min(unlabeled)
    return pm, pf


def _parse_single_age_expr(text: str) -> tuple[int | None, int | None]:
    if not text:
        return None, None
    # Explicit age range: "20〜35歳", "25～39才", "24歳〜38歳"
    m = re.search(r"(\d{2})\s*(?:歳|才)?\s*[〜～\-−~]\s*(\d{2})\s*(?:歳|才)", text)
    if m:
        a, b = int(m.group(1)), int(m.group(2))
        if 18 <= a <= b <= 80:
            return a, b
    # Open lower bound: "30歳以上"
    m_min = re.search(r"(\d{2})\s*(?:歳|才)\s*以上", text)
    if m_min:
        a = int(m_min.group(1))
        if 18 <= a <= 80:
            return a, None
    # Open upper bound: "35歳以下", "35歳まで", "〜35歳"
    m_max = re.search(r"(?:[〜～~]\s*)?(\d{2})\s*(?:歳|才)\s*(?:以下|まで)", text)
    if m_max:
        b = int(m_max.group(1))
        if 18 <= b <= 80:
            return None, b
    m_max2 = re.search(r"[〜～~]\s*(\d{2})\s*(?:歳|才)", text)
    if m_max2:
        b = int(m_max2.group(1))
        if 18 <= b <= 80:
            return None, b
    m_lt = re.search(r"(\d{2})\s*(?:歳|才)\s*未満", text)
    if m_lt:
        b = int(m_lt.group(1)) - 1
        if 18 <= b <= 80:
            return None, b
    return None, None


def extract_ages(text: str) -> tuple[int | None, int | None]:
    if not text:
        return None, None
    # Explicit age ranges like "20〜35歳", "25～39才", "24歳〜38歳"
    mins: list[int] = []
    maxs: list[int] = []
    for m in re.finditer(r"(\d{2})\s*(?:歳|才)?\s*[〜～\-−~]\s*(\d{2})\s*(?:歳|才)", text):
        a, b = int(m.group(1)), int(m.group(2))
        if 18 <= a <= b <= 80:
            mins.append(a)
            maxs.append(b)
    if mins and maxs:
        return min(mins), max(maxs)
    # Single-sided bounds ("30歳以上", "35歳以下", "〜35歳", "35歳未満")
    lo, hi = _parse_single_age_expr(text)
    if lo is not None or hi is not None:
        return lo, hi
    # "U35" / "Under35"
    m_u = re.search(r"(?:U|Under)\s*(\d{2})", text, re.I)
    if m_u:
        b = int(m_u.group(1))
        if 22 <= b <= 65:
            return 20, b
    # Half-decade expressions like "20代後半〜30代前半", "20代前半"
    half_mins: list[int] = []
    half_maxs: list[int] = []
    for m in re.finditer(r"(20|30|40|50|60)代(前半|半ば|後半)", text):
        dec = int(m.group(1))
        part = m.group(2)
        if part == "前半":
            half_mins.append(dec)
            half_maxs.append(dec + 4)
        elif part == "半ば":
            half_mins.append(dec + 3)
            half_maxs.append(dec + 7)
        else:
            half_mins.append(dec + 5)
            half_maxs.append(dec + 9)
    # Combined decade ranges like "20・30代", "20･30代", "30/40代"
    decades: list[int] = []
    for m in re.finditer(r"(20|30|40|50|60)\s*[・･/／,、〜～~-]\s*(20|30|40|50|60)代", text):
        decades.extend([int(m.group(1)), int(m.group(2))])
    decades.extend(int(x) for x in re.findall(r"(20|30|40|50|60)代(?!前半|半ば|後半)", text))
    for dec in decades:
        half_mins.append(dec)
        half_maxs.append(dec + 9)
    if half_mins and half_maxs:
        return min(half_mins), max(half_maxs)
    # Japanese age-group slang ("アラサー", "アラフォー", "アラフィフ", "アラ還")
    slang_mins: list[int] = []
    slang_maxs: list[int] = []
    for kw, a, b in (
        ("アラサー", 25, 34),
        ("アラフォー", 35, 44),
        ("アラフィフ", 45, 54),
        ("アラ還", 55, 64),
    ):
        if kw in text:
            slang_mins.append(a)
            slang_maxs.append(b)
    if slang_mins:
        return min(slang_mins), max(slang_maxs)
    # Birth era / decade hints (relative to current year)
    cur_year = dt.datetime.now(JST).year
    if "平成生まれ" in text:
        return 20, max(25, cur_year - 1989)
    m_born = re.search(r"(?:19)?(70|80|90)年代生まれ", text)
    if m_born:
        start_y = 1900 + int(m_born.group(1))
        return max(20, cur_year - (start_y + 9)), cur_year - start_y
    return None, None


def extract_gender_ages_from_text(text: str) -> tuple[int | None, int | None, int | None, int | None]:
    """Extract separate (male_min, male_max, female_min, female_max) when explicitly labeled in text."""
    if not text:
        return None, None, None, None
    m_min = m_max = f_min = f_max = None
    m_male = re.search(r"男性[^\n女性]{0,18}?(\d{2}\s*(?:歳|才)?\s*[〜～\-−~]\s*\d{2}\s*(?:歳|才)|\d{2}\s*(?:歳|才)\s*(?:以上|以下|まで|未満)|[〜～~]\s*\d{2}\s*(?:歳|才))", text)
    if m_male:
        m_min, m_max = _parse_single_age_expr(m_male.group(1))
    m_fem = re.search(r"女性[^\n男性]{0,18}?(\d{2}\s*(?:歳|才)?\s*[〜～\-−~]\s*\d{2}\s*(?:歳|才)|\d{2}\s*(?:歳|才)\s*(?:以上|以下|まで|未満)|[〜～~]\s*\d{2}\s*(?:歳|才))", text)
    if m_fem:
        f_min, f_max = _parse_single_age_expr(m_fem.group(1))
    return m_min, m_max, f_min, f_max


def _strip_scripts_and_svgs(html_body: str) -> str:
    return re.sub(r"<(?:script|svg|style)[^>]*>.*?</(?:script|svg|style)>", "", html_body, flags=re.S | re.I)


def extract_machicon_html_ages(html_body: str) -> dict[str, tuple[int | None, int | None, int | None, int | None]]:
    """Map machicon event ID -> (male_min, male_max, female_min, female_max) from listing HTML."""
    clean = _strip_scripts_and_svgs(html_body)
    matches = list(re.finditer(r'href="/events/([A-Za-z0-9]+)/"', clean))
    out: dict[str, tuple[int | None, int | None, int | None, int | None]] = {}
    age_pat = re.compile(r"\d{2}\s*[〜～~-]\s*\d{2}\s*歳|\d{2}\s*歳(?:以上|以下|まで|未満)|[〜～~]\s*\d{2}\s*歳")
    for i, m in enumerate(matches):
        eid = m.group(1)
        if eid in out:
            continue
        end = len(clean)
        for m2 in matches[i + 1 :]:
            if m2.group(1) != eid:
                end = m2.start()
                break
        txt = strip_html(clean[m.start() : min(end, m.start() + 8000)])
        exprs = age_pat.findall(txt)
        if not exprs:
            continue
        m_min, m_max = _parse_single_age_expr(exprs[0])
        f_min, f_max = _parse_single_age_expr(exprs[1]) if len(exprs) >= 2 else (m_min, m_max)
        if any(x is not None for x in (m_min, m_max, f_min, f_max)):
            out[eid] = (m_min, m_max, f_min, f_max)
    return out


def extract_omikale_html_ages(html_body: str) -> dict[str, tuple[int | None, int | None, int | None, int | None]]:
    """Map omikale detail ID -> (male_min, male_max, female_min, female_max) from listing HTML."""
    clean = _strip_scripts_and_svgs(html_body)
    matches = list(re.finditer(r'href="https://party-calendar\.net/detail/(\d+)"', clean))
    out: dict[str, tuple[int | None, int | None, int | None, int | None]] = {}
    for i, m in enumerate(matches):
        eid = m.group(1)
        if eid in out:
            continue
        end = len(clean)
        for m2 in matches[i + 1 :]:
            if m2.group(1) != eid:
                end = m2.start()
                break
        txt = strip_html(clean[m.start() : min(end, m.start() + 7000)])
        m_min, m_max, f_min, f_max = extract_gender_ages_from_text(txt)
        if any(x is not None for x in (m_min, m_max, f_min, f_max)):
            out[eid] = (m_min, m_max, f_min, f_max)
    return out


def extract_fiore_html_ages(html_body: str) -> dict[str, tuple[int | None, int | None, int | None, int | None]]:
    """Map fiore party_detail ID -> (male_min, male_max, female_min, female_max) from listing HTML."""
    clean = _strip_scripts_and_svgs(html_body)
    out: dict[str, tuple[int | None, int | None, int | None, int | None]] = {}
    for m in re.finditer(r'href="/party_detail/([A-Za-z0-9]+)"', clean):
        eid = m.group(1)
        if eid in out:
            continue
        txt = strip_html(clean[max(0, m.start() - 1800) : m.start() + 200])
        m_min, m_max, f_min, f_max = extract_gender_ages_from_text(txt)
        if any(x is not None for x in (m_min, m_max, f_min, f_max)):
            out[eid] = (m_min, m_max, f_min, f_max)
    return out


def classify_category(title: str, desc: str = "", default: str = "街コン") -> str:
    text = f"{title} {desc}"
    if re.search(r"(謎解き|脱出ゲーム|マーダーミステリー|人狼)", text):
        return "謎解き"
    if re.search(r"(料理合コン|料理コン|クッキング|パスタ作り|お菓子作り|スイーツ作り|パン作り|餃子作り|たこ焼きパーティー|料理教室|一緒に料理|料理を作)", text):
        return "料理"
    if re.search(r"(フットサル|テニス|バドミントン|ランニング|マラソン|ボルダリング|ボウリング|ボーリング|ダーツ|ゴルフ|卓球|バレーボール|バスケ|スポーツコン)", text):
        return "スポーツ"
    if re.search(r"(散策|お散歩|さんぽ|ウォーキング|ハイキング|登山|BBQ|バーベキュー|キャンプ|動物園|水族館|アウトドア|寺社|神社.*参拝|公園.*歩|バスツアー)", text):
        return "アウトドア"
    if re.search(r"(アニメ|マンガ|漫画|オタク|オタパ|ゲーム好き|ボードゲーム|ボドゲ|映画好き|音楽好き|K-POP|推し活|ペット好き|猫好き|犬好き|読書会|旅行好き|カフェ会|MBTI|16タイプ|性格タイプ|趣味コン|趣味友|社会人サークル|クラフトビール)", text, re.I):
        return "趣味コン"
    if re.search(r"(婚活|お見合い|結婚|ペアシート|個室1vs1|個室婚活|1対1トーク|マリアージュ)", text):
        return "婚活パーティー"
    if re.search(r"(街コン|恋活|合コン|飲み会|はしご酒|フェス|パーティー|交流会)", text):
        return "街コン"
    return default


def detect_prefecture(*texts: str, fallback: str | None = None) -> str | None:
    joined = " ".join(t for t in texts if t)
    # Full prefecture names first (e.g. 東京都, 大阪府, 神奈川県)
    for short, full, _slug, _lat, _lng in PREFECTURES:
        if full in joined:
            return short
    # Short names next (check longest first)
    for short, _full, _slug, _lat, _lng in sorted(PREFECTURES, key=lambda x: len(x[0]), reverse=True):
        if short in joined:
            return short
    # Infer from unambiguous place names
    for kw, p_short, _label, _lat, _lng in PLACES_SORTED_ALL:
        if len(kw) >= 2 and kw in joined:
            return p_short
    return fallback


def deterministic_jitter(event_id: str, scale: float = 0.0022) -> tuple[float, float]:
    h = hashlib.md5(event_id.encode("utf-8")).digest()
    a = (int.from_bytes(h[:4], "big") / 0xFFFFFFFF) * 2.0 * math.pi
    r = (0.25 + 0.75 * (int.from_bytes(h[4:8], "big") / 0xFFFFFFFF)) * scale
    return round(math.sin(a) * r, 5), round(math.cos(a) * r, 5)


def resolve_location(
    event_id: str,
    pref_hint: str | None,
    locality: str,
    venue: str,
    address: str,
    title: str,
    raw_lat: float | None = None,
    raw_lng: float | None = None,
) -> tuple[str, float, float] | None:
    pref = detect_prefecture(pref_hint or "", address, locality, venue, title, fallback=pref_hint)
    if pref and pref not in PREF_BY_SHORT:
        pref = PREF_BY_FULL.get(pref, (None,))[0]

    search_text = f"{locality} {venue} {address} {title}"
    matched_place = None
    if pref and pref in PLACES_BY_PREF:
        for pl in PLACES_BY_PREF[pref]:
            if pl[0] in search_text:
                matched_place = pl
                break
    elif not pref:
        for pl in PLACES_SORTED_ALL:
            if len(pl[0]) >= 2 and pl[0] in search_text:
                matched_place = pl
                pref = pl[1]
                break

    if not pref:
        return None

    area_city = matched_place[2] if matched_place else ""
    if not area_city and locality:
        loc_clean = re.sub(r"^(?:北海道|東京都|(?:大阪|京都)府|.+?県)", "", locality).strip()
        loc_clean = re.sub(r"(?:市|区|町|村)$", "", loc_clean).strip()
        if loc_clean and len(loc_clean) <= 8:
            area_city = loc_clean
    area = f"{pref}・{area_city}" if area_city and area_city != pref else pref

    # Prefer exact venue coordinates if valid within Japan
    if (
        raw_lat is not None
        and raw_lng is not None
        and 24.0 <= raw_lat <= 46.0
        and 122.0 <= raw_lng <= 146.5
    ):
        return area, round(raw_lat, 5), round(raw_lng, 5)

    if matched_place:
        base_lat, base_lng = matched_place[3], matched_place[4]
    else:
        _, _, _, base_lat, base_lng = PREF_BY_SHORT[pref]
    dlat, dlng = deterministic_jitter(event_id)
    return area, round(base_lat + dlat, 5), round(base_lng + dlng, 5)


def should_exclude(title: str, venue: str = "", desc: str = "", mode: str = "") -> bool:
    if mode and "OnlineEventAttendanceMode" in mode:
        return True
    if EXCLUDE_PATTERNS.search(f"{title} {venue}"):
        return True
    if re.search(r"(既婚者|既婚限定|無料相談会|個別相談会)", desc or ""):
        return True
    return False


def make_event(
    *,
    source: str,
    raw_id: str,
    title: str,
    category: str,
    start: dt.datetime,
    end: dt.datetime | None,
    pref_hint: str | None,
    locality: str,
    venue: str,
    address: str,
    url: str,
    now: dt.datetime,
    age_min: int | None = None,
    age_max: int | None = None,
    age_male_min: int | None = None,
    age_male_max: int | None = None,
    age_female_min: int | None = None,
    age_female_max: int | None = None,
    price_male: int | None = None,
    price_female: int | None = None,
    capacity: int | None = None,
    description: str = "",
    raw_lat: float | None = None,
    raw_lng: float | None = None,
    attendance_mode: str = "",
    shown_description: str | None = None,
) -> dict[str, Any] | None:
    # description は年齢・カテゴリの判定にだけ使う。 画面に出す文は shown_description
    # (省くと description の短い抜粋)。 元サイトの紹介文を出さない時は "" を渡す
    title = clean_title(title)
    venue = strip_html(venue)
    if len(venue) > 70:
        venue = venue[:69].rstrip() + "…"
    desc = clean_desc(description)

    if not title or not url or not url.startswith("http"):
        return None
    if should_exclude(title, venue, desc, attendance_mode):
        return None

    if end is None or end <= start:
        end = start + dt.timedelta(hours=2)
    # Exclude already-started events, finished events, and multi-day placeholder listings
    if start < now - dt.timedelta(hours=1):
        return None
    if end < now + dt.timedelta(hours=1):
        return None
    if (end - start) > dt.timedelta(hours=24):
        return None
    if start > now + dt.timedelta(days=120):
        return None

    eid = f"{source}-{raw_id}"
    loc = resolve_location(eid, pref_hint, locality, venue, address, title, raw_lat, raw_lng)
    if not loc:
        return None
    area, lat, lng = loc

    # Try extracting gender-specific ages from title first, then description if not supplied
    if all(x is None for x in (age_male_min, age_male_max, age_female_min, age_female_max)):
        age_male_min, age_male_max, age_female_min, age_female_max = extract_gender_ages_from_text(title)
        if all(x is None for x in (age_male_min, age_male_max, age_female_min, age_female_max)):
            age_male_min, age_male_max, age_female_min, age_female_max = extract_gender_ages_from_text(desc)

    # Compute overall min/max from gender-specific bounds when available
    if age_min is None and age_max is None:
        mins = [x for x in (age_male_min, age_female_min) if x is not None]
        maxs = [x for x in (age_male_max, age_female_max) if x is not None]
        if mins or maxs:
            age_min = min(mins) if mins else None
            age_max = max(maxs) if maxs else None
        else:
            age_min, age_max = extract_ages(title)
            if age_min is None and age_max is None:
                age_min, age_max = extract_ages(desc)

    ev: dict[str, Any] = {
        "id": eid,
        "source": source,
        "sourceName": SOURCE_META[source]["name"],
        "title": title,
        "category": category,
        "start": start.isoformat(timespec="seconds"),
        "end": end.isoformat(timespec="seconds"),
        "area": area,
        "venue": venue or area,
        "lat": lat,
        "lng": lng,
        "ageMin": age_min,
        "ageMax": age_max,
        "priceMale": price_male,
        "priceFemale": price_female,
        "capacity": capacity,
        "description": public_desc(desc if shown_description is None else shown_description),
        "url": url,
    }
    # Store gender-specific age ranges whenever male and female bounds differ
    has_male = age_male_min is not None or age_male_max is not None
    has_female = age_female_min is not None or age_female_max is not None
    if (has_male or has_female) and (age_male_min != age_female_min or age_male_max != age_female_max):
        if has_male:
            ev["ageMaleMin"] = age_male_min
            ev["ageMaleMax"] = age_male_max
        if has_female:
            ev["ageFemaleMin"] = age_female_min
            ev["ageFemaleMax"] = age_female_max
    return ev


def stable_hash(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:10]


# ---------------------------------------------------------------------------
# Source Fetchers (9 live sources)
# ---------------------------------------------------------------------------
def fetch_machicon(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for pref_short, _full, slug, _lat, _lng in PREFECTURES:
        url = f"https://machicon.jp/areas/{slug}/"
        body = fetch_text(url)
        if not body:
            continue
        html_ages = extract_machicon_html_ages(body)
        for item in parse_json_ld_events(body):
            ev_url = str(item.get("url") or "").strip()
            if not ev_url or ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)
            start = parse_iso_jst(item.get("startDate"))
            if not start:
                continue
            end = parse_iso_jst(item.get("endDate"))
            loc = item.get("location") if isinstance(item.get("location"), dict) else {}
            addr = loc.get("address") if isinstance(loc.get("address"), dict) else {}
            locality = str(loc.get("name") or "")
            region = str(addr.get("addressRegion") or pref_short)
            pm, pf = extract_prices_from_offers(item.get("offers"))
            title = str(item.get("name") or "")
            org = item.get("organizer")
            org_name = org.get("name") if isinstance(org, dict) else ""
            desc = f"主催：{org_name}" if org_name else str(item.get("description") or "")
            raw_id = re.sub(r"[^A-Za-z0-9_-]", "", ev_url.rstrip("/").split("/")[-1]) or stable_hash(ev_url)
            m_min, m_max, f_min, f_max = html_ages.get(raw_id, (None, None, None, None))
            ev = make_event(
                source="machicon",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, desc, default="街コン"),
                start=start,
                end=end,
                pref_hint=region,
                locality=locality,
                venue=locality or f"{pref_short}エリア",
                address=f"{region} {locality}",
                url=ev_url,
                now=now,
                age_male_min=m_min,
                age_male_max=m_max,
                age_female_min=f_min,
                age_female_max=f_max,
                price_male=pm,
                price_female=pf,
                description=desc,
                shown_description=f"主催：{org_name}" if org_name else "",
                attendance_mode=str(item.get("eventAttendanceMode") or ""),
            )
            if ev:
                results.append(ev)
        time.sleep(0.15)
    return results


def fetch_omikale(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for pref_short, _full, slug, _lat, _lng in PREFECTURES:
        url = f"https://party-calendar.net/area/{slug}"
        body = fetch_text(url)
        if not body:
            continue
        html_ages = extract_omikale_html_ages(body)
        for item in parse_json_ld_events(body):
            ev_url = str(item.get("url") or "").strip()
            if not ev_url or ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)
            start = parse_iso_jst(item.get("startDate"))
            if not start:
                continue
            end = parse_iso_jst(item.get("endDate"))
            loc = item.get("location") if isinstance(item.get("location"), dict) else {}
            addr = loc.get("address") if isinstance(loc.get("address"), dict) else {}
            locality = str(addr.get("addressLocality") or loc.get("name") or "")
            region = str(addr.get("addressRegion") or pref_short)
            pm, pf = extract_prices_from_offers(item.get("offers"), order_male_first=True)
            title = str(item.get("name") or "")
            raw_desc = str(item.get("description") or "")
            raw_id = re.sub(r"[^A-Za-z0-9_-]", "", ev_url.rstrip("/").split("/")[-1]) or stable_hash(ev_url)
            m_min, m_max, f_min, f_max = html_ages.get(raw_id, (None, None, None, None))
            if all(x is None for x in (m_min, m_max, f_min, f_max)):
                m_min, m_max, f_min, f_max = extract_gender_ages_from_text(f"{title} {raw_desc}")
            age_min = age_max = None
            if all(x is None for x in (m_min, m_max, f_min, f_max)):
                age_min, age_max = extract_ages(f"{title} {raw_desc}")
            ev = make_event(
                source="omikale",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, raw_desc, default="婚活パーティー"),
                start=start,
                end=end,
                pref_hint=region,
                locality=locality,
                venue=str(loc.get("name") or locality),
                address=f"{region} {locality}",
                url=ev_url,
                now=now,
                age_min=age_min,
                age_max=age_max,
                age_male_min=m_min,
                age_male_max=m_max,
                age_female_min=f_min,
                age_female_max=f_max,
                price_male=pm,
                price_female=pf,
                description=raw_desc,
                shown_description="",
                attendance_mode=str(item.get("eventAttendanceMode") or ""),
            )
            if ev:
                results.append(ev)
        time.sleep(0.15)
    return results


def fetch_fiore(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for slug in FIORE_PREF_SLUGS:
        pref_short = PREF_BY_SLUG[slug][0]
        url = f"https://www.fiore-party.com/pref/pref_{slug}"
        body = fetch_text(url)
        if not body:
            continue
        html_ages = extract_fiore_html_ages(body)
        for item in parse_json_ld_events(body):
            ev_url = str(item.get("url") or "").strip()
            if not ev_url or ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)
            start = parse_iso_jst(item.get("startDate"))
            if not start:
                continue
            end = parse_iso_jst(item.get("endDate"))
            loc = item.get("location") if isinstance(item.get("location"), dict) else {}
            addr = loc.get("address") if isinstance(loc.get("address"), dict) else {}
            region = str(addr.get("addressRegion") or pref_short)
            locality = str(addr.get("addressLocality") or "")
            street = str(addr.get("streetAddress") or "")
            venue = str(loc.get("name") or "")
            pm, pf = extract_prices_from_offers(item.get("offers"), order_male_first=True)
            title = str(item.get("name") or "")
            raw_id = re.sub(r"[^A-Za-z0-9_-]", "", ev_url.rstrip("/").split("/")[-1]) or stable_hash(ev_url)
            m_min, m_max, f_min, f_max = html_ages.get(raw_id, (None, None, None, None))
            ev = make_event(
                source="fiore",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, "", default="婚活パーティー"),
                start=start,
                end=end,
                pref_hint=region,
                locality=locality,
                venue=venue,
                address=f"{region} {locality} {street}",
                url=ev_url,
                now=now,
                age_male_min=m_min,
                age_male_max=m_max,
                age_female_min=f_min,
                age_female_max=f_max,
                price_male=pm,
                price_female=pf,
                description=str(item.get("description") or ""),
                shown_description="",
                attendance_mode=str(item.get("eventAttendanceMode") or ""),
            )
            if ev:
                results.append(ev)
        time.sleep(0.2)
    return results


def fetch_kokuchpro(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for page_url in KOKUCHPRO_PAGES:
        body = fetch_text(page_url)
        if not body:
            continue
        for item in parse_json_ld_events(body):
            ev_url = str(item.get("url") or "").strip()
            if not ev_url or ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)
            start = parse_iso_jst(item.get("startDate"))
            if not start:
                continue
            end = parse_iso_jst(item.get("endDate"))
            loc = item.get("location") if isinstance(item.get("location"), dict) else {}
            venue = str(loc.get("name") or "")
            addr_raw = loc.get("address")
            if isinstance(addr_raw, dict):
                address = " ".join(
                    str(addr_raw.get(k) or "")
                    for k in ("addressRegion", "addressLocality", "streetAddress")
                )
            else:
                address = str(addr_raw or "")
            geo = loc.get("geo") if isinstance(loc.get("geo"), dict) else {}
            raw_lat = raw_lng = None
            try:
                if geo.get("latitude") and geo.get("longitude"):
                    raw_lat = float(geo["latitude"])
                    raw_lng = float(geo["longitude"])
            except (TypeError, ValueError):
                raw_lat = raw_lng = None
            title = str(item.get("name") or "")
            desc = str(item.get("description") or "")
            # Extract price hint from description if mentioned (e.g. 男性6,980円・女性無料)
            pm = pf = None
            m_m = re.search(r"男性\s*([0-9,]+)円", desc)
            if m_m:
                pm = parse_int_price(m_m.group(1))
            m_f = re.search(r"女性\s*(無料|[0-9,]+円)", desc)
            if m_f:
                pf = 0 if m_f.group(1) == "無料" else parse_int_price(m_f.group(1))
            raw_id = stable_hash(ev_url)
            ev = make_event(
                source="kokuchpro",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, desc, default="街コン"),
                start=start,
                end=end,
                pref_hint=None,
                locality="",
                venue=venue,
                address=address,
                url=ev_url,
                now=now,
                price_male=pm,
                price_female=pf,
                description=desc,
                shown_description="",
                raw_lat=raw_lat,
                raw_lng=raw_lng,
                attendance_mode=str(item.get("eventAttendanceMode") or ""),
            )
            if ev:
                results.append(ev)
        time.sleep(0.25)
    return results


def fetch_rooters(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for page in range(1, 8):
        url = f"https://www.team-rooters.com/schedule?page={page}"
        body = fetch_text(url)
        if not body:
            break
        items = parse_json_ld_events(body)
        if not items:
            break
        for item in items:
            ev_url = str(item.get("url") or "").strip()
            if not ev_url or ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)
            start = parse_iso_jst(item.get("startDate"))
            if not start:
                continue
            end = parse_iso_jst(item.get("endDate"))
            loc = item.get("location") if isinstance(item.get("location"), dict) else {}
            addr = loc.get("address") if isinstance(loc.get("address"), dict) else {}
            region = str(addr.get("addressRegion") or "")
            locality = str(addr.get("addressLocality") or "")
            street = str(addr.get("streetAddress") or "")
            venue = str(loc.get("name") or "")
            pm, pf = extract_prices_from_offers(item.get("offers"))
            title = str(item.get("name") or "")
            desc = str(item.get("description") or "")
            raw_id = re.sub(r"[^A-Za-z0-9_-]", "", ev_url.rstrip("/").split("/")[-1]) or stable_hash(ev_url)
            ev = make_event(
                source="rooters",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, desc, default="街コン"),
                start=start,
                end=end,
                pref_hint=region,
                locality=locality,
                venue=venue,
                address=f"{region} {locality} {street}",
                url=ev_url,
                now=now,
                price_male=pm,
                price_female=pf,
                description=desc,
                shown_description="",
                attendance_mode=str(item.get("eventAttendanceMode") or ""),
            )
            if ev:
                results.append(ev)
        time.sleep(0.25)
    return results


def fetch_evenz(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    urls = [
        "https://e-venz.com/events/koikatsu/",
        "https://e-venz.com/events/coupling/",
        "https://e-venz.com/events/outdoor/",
        "https://e-venz.com/events/circle/",
    ]
    for page_url in urls:
        body = fetch_text(page_url, timeout=16)
        if not body:
            continue
        default_cat = "婚活パーティー" if "coupling" in page_url else (
            "アウトドア" if "outdoor" in page_url else (
                "趣味コン" if "circle" in page_url else "街コン"
            )
        )
        for item in parse_json_ld_events(body):
            ev_url = str(item.get("url") or "").strip()
            if not ev_url or ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)
            start = parse_iso_jst(item.get("startDate"))
            if not start:
                continue
            end = parse_iso_jst(item.get("endDate"))
            loc = item.get("location") if isinstance(item.get("location"), dict) else {}
            addr = loc.get("address") if isinstance(loc.get("address"), dict) else {}
            region = str(addr.get("addressRegion") or "")
            street = str(addr.get("streetAddress") or "")
            venue = str(loc.get("name") or "")
            pm, pf = extract_prices_from_offers(item.get("offers"), order_male_first=False)
            title = str(item.get("name") or "")
            desc = str(item.get("description") or "")
            raw_id = re.sub(r"[^A-Za-z0-9_-]", "", ev_url.rstrip("/").split("/")[-1]) or stable_hash(ev_url)
            ev = make_event(
                source="evenz",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, desc, default=default_cat),
                start=start,
                end=end,
                pref_hint=region,
                locality="",
                venue=venue,
                address=f"{region} {street}",
                url=ev_url,
                now=now,
                price_male=pm,
                price_female=pf,
                description=desc,
                shown_description="",
                attendance_mode=str(item.get("eventAttendanceMode") or ""),
            )
            if ev:
                results.append(ev)
        time.sleep(0.3)
    return results


def fetch_otocon(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    card_re = re.compile(r'<a class="card" href="(/party/[A-Za-z0-9]+)">(.*?)</a>', re.S)
    for page in range(1, 9):
        url = f"https://www.otocon.jp/search?page={page}"
        body = fetch_text(url)
        if not body:
            break
        matches = list(card_re.finditer(body))
        if not matches:
            break
        for m in matches:
            path, inner = m.group(1), m.group(2)
            ev_url = "https://www.otocon.jp" + path
            if ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)

            m_name = re.search(r'<div class="name">(.*?)</div>', inner, re.S)
            m_meta = re.search(r'<div class="meta">(.*?)</div>', inner, re.S)
            m_venue = re.search(r'<div class="venue">(.*?)</div>', inner, re.S)
            m_theme = re.search(r'<div class="theme">(.*?)</div>', inner, re.S)

            title = strip_html(m_name.group(1)) if m_name else ""
            meta_html = m_meta.group(1) if m_meta else ""
            m_pref = re.search(r'<span class="tagbox fill">(.*?)</span>', meta_html, re.S)
            m_city = re.search(r'<span class="tagbox out">(.*?)</span>', meta_html, re.S)
            pref_hint = strip_html(m_pref.group(1)) if m_pref else ""
            city_hint = strip_html(m_city.group(1)) if m_city else ""

            meta_text = strip_html(meta_html)
            m_dt = re.search(r"(\d{1,2})/(\d{1,2})\([^)]+\)\s*(\d{1,2}):(\d{2})\s*[〜～~-]\s*(\d{1,2}):(\d{2})", meta_text)
            if not m_dt:
                continue
            mo, da, sh, sm, eh, em = (int(x) for x in m_dt.groups())
            start = resolve_md_jst(mo, da, sh, sm, now)
            if not start:
                continue
            end = start.replace(hour=eh, minute=em)
            if end <= start:
                end = end + dt.timedelta(days=1)

            m_mage = re.search(r'<div class="genbox m">.*?<span class="age">(.*?)</span>', inner, re.S)
            m_fage = re.search(r'<div class="genbox f">.*?<span class="age">(.*?)</span>', inner, re.S)
            m_min, m_max = extract_ages(strip_html(m_mage.group(1))) if m_mage else (None, None)
            f_min, f_max = extract_ages(strip_html(m_fage.group(1))) if m_fage else (None, None)
            venue = strip_html(m_venue.group(1)) if m_venue else ""
            theme = strip_html(m_theme.group(1)) if m_theme else ""
            raw_id = path.split("/")[-1]

            ev = make_event(
                source="otocon",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, theme, default="婚活パーティー"),
                start=start,
                end=end,
                pref_hint=pref_hint,
                locality=city_hint,
                venue=venue,
                address=f"{pref_hint} {city_hint} {venue}",
                url=ev_url,
                now=now,
                age_male_min=m_min,
                age_male_max=m_max,
                age_female_min=f_min,
                age_female_max=f_max,
                description=theme or "OTOCON（おとコン）主催の少人数・会話重視の婚活パーティー",
            )
            if ev:
                results.append(ev)
        time.sleep(0.25)
    return results


def fetch_chaneclaire(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    item_re = re.compile(r'<a href="(/schedule/(\d+)\.html)"[^>]*>\s*<article>(.*?)</article>', re.S)
    for page in range(1, 7):
        url = f"https://www.2400.co.jp/schedule?page={page}"
        body = fetch_text(url)
        if not body:
            break
        matches = list(item_re.finditer(body))
        if not matches:
            break
        for m in matches:
            path, raw_id, art = m.group(1), m.group(2), m.group(3)
            ev_url = "https://www.2400.co.jp" + path
            if ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)

            m_date = re.search(r'<time[^>]*datetime="(\d{4}-\d{2}-\d{2})"[^>]*>(.*?)</time>', art, re.S)
            if not m_date:
                continue
            date_str = m_date.group(1)
            time_text = strip_html(m_date.group(2))
            m_hm = re.search(r"(\d{1,2}):(\d{2})", time_text)
            if not m_hm:
                continue
            start = parse_iso_jst(f"{date_str} {m_hm.group(1)}:{m_hm.group(2)}:00")
            if not start:
                continue

            m_place = re.search(r'<div class="txt-detailTxt-add[^"]*">(.*?)</div>', art, re.S)
            m_type = re.search(r'<p class="txt-detailTxt-venue[^"]*">(.*?)</p>', art, re.S)
            m_ttl = re.search(r'<h2 class="ttl-venue-inner[^"]*">(.*?)</h2>', art, re.S)

            venue_raw = strip_html(m_place.group(1)) if m_place else ""
            vtype = strip_html(m_type.group(1)) if m_type else ""
            title = strip_html(m_ttl.group(1)) if m_ttl else ""
            if not title:
                continue

            # Extract male / female ages and prices from list-venue-man / list-venue-woman
            plain = strip_html(art)
            pm = pf = None
            m_min = m_max = f_min = f_max = None
            m_man = re.search(r"男性(.*?)女性", plain)
            m_wom = re.search(r"女性(.*)$", plain)
            if m_man:
                m_txt = m_man.group(1)
                p_match = re.search(r"[¥￥]\s*([0-9,]+)", m_txt)
                if p_match:
                    pm = parse_int_price(p_match.group(1))
                m_min, m_max = extract_ages(m_txt)
            if m_wom:
                f_txt = m_wom.group(1)
                p_match = re.search(r"[¥￥]\s*([0-9,]+)", f_txt)
                if p_match:
                    pf = parse_int_price(p_match.group(1))
                f_min, f_max = extract_ages(f_txt)

            venue = f"{venue_raw}（{vtype}）" if vtype and vtype not in venue_raw else venue_raw
            ev = make_event(
                source="chaneclaire",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, vtype, default="婚活パーティー"),
                start=start,
                end=start + dt.timedelta(hours=1, minutes=30),
                pref_hint=None,
                locality=venue_raw,
                venue=venue,
                address=venue_raw,
                url=ev_url,
                now=now,
                age_male_min=m_min,
                age_male_max=m_max,
                age_female_min=f_min,
                age_female_max=f_max,
                price_male=pm,
                price_female=pf,
                description="シャンクレール主催の婚活パーティー・街コン",
            )
            if ev:
                results.append(ev)
        time.sleep(0.25)
    return results


def fetch_tunagate(now: dt.datetime) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    urls = [
        ("https://tunagate.com/search/all/2858", None),
        ("https://tunagate.com/search/all/2163", None),
        ("https://tunagate.com/search/all/13180?event_condition=event", None),
        ("https://tunagate.com/search/tokyo/2858", "東京"),
        ("https://tunagate.com/search/osaka/2858", "大阪"),
        ("https://tunagate.com/search/aichi/2858", "愛知"),
        ("https://tunagate.com/search/fukuoka/2858", "福岡"),
        ("https://tunagate.com/search/kanagawa/2858", "神奈川"),
        ("https://tunagate.com/search/hokkaido/2858", "北海道"),
    ]
    card_re = re.compile(
        r'<a href="(/circle/\d+/events/(\d+))" class="ev26__link[^"]*">(.*?)</a>',
        re.S,
    )
    for page_url, pref_default in urls:
        body = fetch_text(page_url)
        if not body:
            continue
        for m in card_re.finditer(body):
            path, raw_id, inner = m.group(1), m.group(2), m.group(3)
            ev_url = "https://tunagate.com" + path
            if ev_url in seen_urls:
                continue
            seen_urls.add(ev_url)

            m_date = re.search(r'<span class="ev26__date">(.*?)</span>', inner, re.S)
            m_place = re.search(r'<span class="ev26__place[^"]*">(.*?)</span>', inner, re.S)
            m_title = re.search(r'<p class="ev26__title[^"]*">(.*?)</p>', inner, re.S)
            m_circle = re.search(r'<p class="ev26__circle[^"]*">(.*?)</p>', inner, re.S)

            date_text = strip_html(m_date.group(1)) if m_date else ""
            m_dt = re.search(r"(\d{1,2})/(\d{1,2})\([^)]+\)\s*(\d{1,2}):(\d{2})", date_text)
            if not m_dt:
                continue
            mo, da, sh, sm = (int(x) for x in m_dt.groups())
            start = resolve_md_jst(mo, da, sh, sm, now)
            if not start:
                continue

            pref_text = strip_html(m_place.group(1)) if m_place else (pref_default or "")
            title = strip_html(m_title.group(1)) if m_title else ""
            circle = strip_html(m_circle.group(1)) if m_circle else ""
            desc = f"主催サークル：{circle}（つなげーと）" if circle else "つなげーとの趣味・恋活イベント"

            ev = make_event(
                source="tunagate",
                raw_id=raw_id,
                title=title,
                category=classify_category(title, circle, default="趣味コン"),
                start=start,
                end=start + dt.timedelta(hours=2),
                pref_hint=pref_text,
                locality="",
                venue=f"{pref_text}エリア（詳細は公式サイト）" if pref_text else "詳細は公式サイト",
                address=f"{pref_text} {title}",
                url=ev_url,
                now=now,
                description=desc,
            )
            if ev:
                results.append(ev)
        time.sleep(0.25)
    return results


# ---------------------------------------------------------------------------
# Deduplication, balancing & output
# ---------------------------------------------------------------------------
def dedupe_and_balance(all_events: list[dict[str, Any]], max_per_source_pref: int = 12) -> list[dict[str, Any]]:
    seen_url: set[str] = set()
    seen_sig: set[tuple[str, str, str]] = set()
    unique: list[dict[str, Any]] = []

    # Sort by start date so earliest upcoming events are kept first
    all_events.sort(key=lambda e: (e["start"], e["source"], e["id"]))

    for ev in all_events:
        u = ev["url"]
        if u in seen_url:
            continue
        pref = ev["area"].split("・")[0]
        norm_title = re.sub(r"[\s【】「」『』()（）\[\]★☆♪♡♥✨!！?？~〜～・]", "", ev["title"])[:26]
        sig = (pref, ev["start"][:16], norm_title)
        if sig in seen_sig:
            continue
        seen_url.add(u)
        seen_sig.add(sig)
        unique.append(ev)

    # Cap per (source, prefecture) so the dataset stays well-balanced & snappy
    counts: dict[tuple[str, str], int] = {}
    balanced: list[dict[str, Any]] = []
    for ev in unique:
        pref = ev["area"].split("・")[0]
        key = (ev["source"], pref)
        c = counts.get(key, 0)
        if c >= max_per_source_pref:
            continue
        counts[key] = c + 1
        balanced.append(ev)

    balanced.sort(key=lambda e: (e["start"], e["id"]))
    return balanced


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch real dating/encounter events from 9 Japanese sources.")
    parser.add_argument(
        "--output",
        default="dist/data/events.json",
        help="Output JSON path (default: dist/data/events.json)",
    )
    parser.add_argument(
        "--min-events",
        type=int,
        default=100,
        help="Minimum event count required to overwrite the output file (default: 100)",
    )
    parser.add_argument(
        "--max-per-source-pref",
        type=int,
        default=10,
        help="Max events to keep per (source, prefecture) pair (default: 10)",
    )
    args = parser.parse_args()

    now = dt.datetime.now(JST)
    fetchers = [
        ("machicon", fetch_machicon),
        ("omikale", fetch_omikale),
        ("fiore", fetch_fiore),
        ("kokuchpro", fetch_kokuchpro),
        ("rooters", fetch_rooters),
        ("evenz", fetch_evenz),
        ("otocon", fetch_otocon),
        ("chaneclaire", fetch_chaneclaire),
        ("tunagate", fetch_tunagate),
    ]

    all_events: list[dict[str, Any]] = []
    raw_counts: dict[str, int] = {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=len(fetchers)) as pool:
        future_map = {pool.submit(fn, now): name for name, fn in fetchers}
        for fut in concurrent.futures.as_completed(future_map):
            name = future_map[fut]
            try:
                evs = fut.result()
                raw_counts[name] = len(evs)
                all_events.extend(evs)
                print(f"[ok] {name}: {len(evs)} events fetched", file=sys.stderr)
            except Exception as exc:
                raw_counts[name] = 0
                print(f"[warn] {name}: failed ({exc})", file=sys.stderr)

    events = dedupe_and_balance(all_events, max_per_source_pref=args.max_per_source_pref)

    source_counts: dict[str, int] = {}
    for ev in events:
        source_counts[ev["source"]] = source_counts.get(ev["source"], 0) + 1

    active_sources = sum(1 for c in source_counts.values() if c > 0)
    print(
        f"[summary] kept {len(events)} events from {active_sources}/{len(fetchers)} sources "
        f"(raw={len(all_events)})",
        file=sys.stderr,
    )
    for sid, meta in SOURCE_META.items():
        print(f"  - {meta['name']} ({sid}): {source_counts.get(sid, 0)} (raw {raw_counts.get(sid, 0)})", file=sys.stderr)

    if len(events) < args.min_events or active_sources < 3:
        print(
            f"[error] too few events ({len(events)}) or active sources ({active_sources}); "
            "keeping existing output file untouched.",
            file=sys.stderr,
        )
        return 1

    sources_summary = [
        {
            "id": meta["id"],
            "name": meta["name"],
            "url": meta["url"],
            "count": source_counts.get(sid, 0),
        }
        for sid, meta in SOURCE_META.items()
        if source_counts.get(sid, 0) > 0
    ]

    payload = {
        "sample": False,
        "updated": now.isoformat(timespec="seconds"),
        "sources": sources_summary,
        "events": events,
    }

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp_path.replace(out_path)
    print(f"[done] wrote {out_path} ({out_path.stat().st_size:,} bytes)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
