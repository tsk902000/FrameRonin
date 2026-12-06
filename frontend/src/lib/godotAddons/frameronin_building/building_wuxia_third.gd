@tool
extends RefCounted
## Third wave of wuxia building classes of the FrameRonin Building add-on (58 classes, 108 wuxia classes in all):
## shops, workshops and shrines built as halls with yard props, earth, cave, Huizhou and bamboo houses, stalls, the
## dragon kiln, temples, pagodas and memorial gates. Defences, bridges, gardens and waterside classes are in
## building_wuxia_works.gd. build(key, ctx, options) returns the same parts as lib/wuxiaBuildingsThird.ts.

const Kit := preload("building_kit.gd")
const Roofs := preload("building_roofs.gd")
const Bodies := preload("building_bodies.gd")
const Wuxia := preload("building_wuxia.gd")
const C := preload("building_court.gd")
const Props := preload("building_props.gd")
const Works := preload("building_wuxia_works.gd")

const LOESS := "#b08a5a"
const BALUSTRADE := "#d9d4c7"
const SEGMENTS := 16
const SQRT2 := 1.4142135623730951
const GRAND_RAISE := [0.0, 0.25, 0.5, 0.25, 0.0]

const CLASSES := [
	{"id": "wx-restaurant", "category": "inn", "names": {"zh": "酒楼", "en": "Restaurant", "ja": "料理屋"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [10, 14], "d": [8, 11], "floors": [2, 3], "defaults": {"balcony": true, "sign": true, "lanterns": true}, "build": "hallprops", "options": {"hall": {"banner": true}, "props": [["table", -0.6, 1.6], ["table", 0.6, 1.6], ["flag", 1.15, 0.8, "#c8402f"]]}},
	{"id": "wx-silk-shop", "category": "shop", "names": {"zh": "绸缎庄", "en": "Silk shop", "ja": "呉服屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [7, 10], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true, "door": "open"}, "build": "hallprops", "options": {"hall": {"openFront": true, "banner": true}, "props": [["cloth", -0.55, 1.4, "#b8322a"], ["cloth", 0.55, 1.4, "#c9a13b"]]}},
	{"id": "wx-rice-shop", "category": "shop", "names": {"zh": "米行", "en": "Rice merchant", "ja": "米屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [7, 10], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true, "door": "open"}, "build": "hallprops", "options": {"hall": {"openFront": true}, "props": [["sacks", -0.5, 1.2], ["sacks", 0.1, 1.4], ["crates", 0.65, 1.2]]}},
	{"id": "wx-bookshop", "category": "shop", "names": {"zh": "书肆", "en": "Bookshop", "ja": "書店"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true, "door": "open"}, "build": "hallprops", "options": {"hall": {"openFront": true}, "props": [["shelf", -0.5, 1.0, "#7a5236"], ["shelf", 0.5, 1.0, "#3d5a7a"], ["table", 0.0, 2.2]]}},
	{"id": "wx-money-house", "category": "shop", "names": {"zh": "钱庄", "en": "Money house", "ja": "両替商"}, "plot": true, "roofs": ["yingshan", "wudian"], "w": [8, 11], "d": [7, 9], "floors": [1, 2], "defaults": {"sign": true, "columns": false}, "build": "hallprops", "options": {"hall": {"porch": false}, "props": [["lions", 0.45, 1.4], ["crates", -0.85, 1.0], ["lantern", 0.85, 1.0]]}},
	{"id": "wx-porcelain-shop", "category": "shop", "names": {"zh": "瓷器铺", "en": "Porcelain shop", "ja": "陶磁器店"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [6, 8], "floors": [1, 2], "defaults": {"sign": true, "door": "open"}, "build": "hallprops", "options": {"hall": {"openFront": true, "banner": true}, "props": [["shelf", -0.5, 1.0, "#e8eef2"], ["jars", 0.45, 1.4, "#3c5f9a"]]}},
	{"id": "wx-carpenter", "category": "workshop", "names": {"zh": "木匠铺", "en": "Carpenter’s workshop", "ja": "大工の仕事場"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [7, 10], "d": [6, 8], "floors": [1, 1], "defaults": {"columns": false, "sign": true}, "build": "hallprops", "options": {"hall": {"openFront": true}, "props": [["woodpile", -0.55, 1.4], ["table", 0.2, 1.4], ["crates", 0.7, 1.2]]}},
	{"id": "wx-dye-workshop", "category": "workshop", "names": {"zh": "染坊", "en": "Dye works", "ja": "染物屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 11], "d": [6, 8], "floors": [1, 1], "defaults": {"columns": false}, "build": "hallprops", "options": {"hall": {"porch": false}, "props": [["vat", -0.7, 1.2, "#2f4f7f"], ["vat", -0.25, 1.2, "#7a2f3f"], ["cloth", 0.45, 1.6, "#2f4f7f"]]}},
	{"id": "wx-paper-mill", "category": "workshop", "names": {"zh": "纸坊", "en": "Paper mill", "ja": "紙すき場"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 11], "d": [6, 8], "floors": [1, 1], "defaults": {"columns": false}, "build": "hallprops", "options": {"hall": {"porch": false}, "props": [["vat", -0.6, 1.2, "#e8e2d0"], ["cloth", 0.4, 1.6, "#f3efe2"]]}},
	{"id": "wx-tofu-shop", "category": "workshop", "names": {"zh": "豆腐坊", "en": "Tofu workshop", "ja": "豆腐屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [5, 7], "floors": [1, 1], "defaults": {"sign": true, "columns": false}, "build": "hallprops", "options": {"hall": {"openFront": true}, "props": [["millstone", -0.4, 1.4], ["vat", 0.45, 1.2, "#f3efe2"]]}},
	{"id": "wx-oil-press", "category": "workshop", "names": {"zh": "油坊", "en": "Oil press", "ja": "油搾り小屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 11], "d": [6, 8], "floors": [1, 1], "defaults": {"columns": false}, "build": "hallprops", "options": {"hall": {"porch": false}, "props": [["press", -0.2, 1.6], ["jars", 0.6, 1.2, "#8a6a2f"]]}},
	{"id": "wx-weaving-house", "category": "workshop", "names": {"zh": "织坊", "en": "Weaving house", "ja": "機織り小屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [7, 10], "d": [6, 8], "floors": [1, 2], "defaults": {}, "build": "hallprops", "options": {"hall": {"openFront": true}, "props": [["loom", -0.45, 1.4], ["loom", 0.45, 1.4, "#c9a13b"]]}},
	{"id": "wx-guandi-temple", "category": "sacred", "names": {"zh": "关帝庙", "en": "Guandi temple", "ja": "関帝廟"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [10, 14], "d": [8, 11], "floors": [1, 1], "defaults": {"plinth": 0.8, "sign": true, "wall": "#b8473a"}, "build": "hallprops", "options": {"props": [["censer", 0.0, 2.0], ["rack", -0.6, 1.6], ["flag", 0.8, 1.2, "#2f6b4f"], ["lions", 0.4, 0.8]]}},
	{"id": "wx-city-god-temple", "category": "sacred", "names": {"zh": "城隍庙", "en": "City god temple", "ja": "城隍廟"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [12, 16], "d": [9, 12], "floors": [1, 1], "defaults": {"plinth": 0.8, "sign": true, "doubleEave": true}, "build": "hallprops", "options": {"hall": {"bays": 5}, "props": [["censer", 0.0, 2.2], ["lantern", -0.5, 1.6], ["lantern", 0.5, 1.6], ["stele", -0.85, 2.4]]}},
	{"id": "wx-dragon-king-temple", "category": "sacred", "names": {"zh": "龙王庙", "en": "Dragon King temple", "ja": "竜王廟"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [8, 11], "d": [7, 9], "floors": [1, 1], "defaults": {"plinth": 0.6, "sign": true}, "build": "hallprops", "options": {"props": [["pool", 0.0, 2.4], ["censer", -0.7, 1.2]]}},
	{"id": "wx-sutra-library", "category": "sacred", "names": {"zh": "藏经阁", "en": "Sutra library", "ja": "経蔵"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [10, 14], "d": [8, 11], "floors": [2, 3], "defaults": {"balcony": true, "plinth": 0.8, "doubleEave": true}, "build": "hallprops", "options": {"props": [["stele", 0.0, 1.8], ["tree", -0.9, 1.4, "#3f6a3a"]]}},
	{"id": "wx-monk-quarters", "category": "sacred", "names": {"zh": "禅房", "en": "Monks’ quarters", "ja": "僧坊"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [12, 16], "d": [6, 8], "floors": [1, 1], "defaults": {"windows": 4}, "build": "hallprops", "options": {"hall": {"bays": 7}, "props": [["rocks", -0.6, 1.6], ["tree", 0.7, 1.4], ["well", 0.1, 1.8]]}},
	{"id": "wx-alchemy-hall", "category": "sacred", "names": {"zh": "炼丹房", "en": "Alchemy hall", "ja": "錬丹房"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [8, 11], "d": [7, 9], "floors": [1, 1], "defaults": {"sign": true, "plinth": 0.6}, "build": "hallprops", "options": {"props": [["tripod", 0.0, 1.8], ["woodpile", -0.75, 1.2], ["jars", 0.7, 1.2, "#5d4a6a"]]}},
	{"id": "wx-armory", "category": "defense", "names": {"zh": "兵器库", "en": "Armoury", "ja": "武器庫"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [10, 14], "d": [7, 9], "floors": [1, 1], "defaults": {"columns": false, "windows": 1}, "build": "hallprops", "options": {"hall": {"porch": false}, "props": [["rack", -0.5, 1.2], ["rack", 0.5, 1.2], ["crates", 0.9, 1.0]]}},
	{"id": "wx-post-station", "category": "inn", "names": {"zh": "驿站", "en": "Post station", "ja": "宿駅"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [10, 14], "d": [8, 10], "floors": [1, 2], "defaults": {"sign": true, "lanterns": true}, "build": "hallprops", "options": {"hall": {"banner": true}, "props": [["cart", -0.7, 1.8], ["trough", 0.3, 1.4], ["hay", 0.85, 1.6], ["flag", 1.1, 0.6, "#c8402f"]]}},
	{"id": "wx-embroidery-tower", "category": "dwelling", "names": {"zh": "绣楼", "en": "Embroidery tower", "ja": "刺繍楼"}, "plot": true, "roofs": ["xieshan", "cuanjian"], "w": [6, 8], "d": [6, 8], "floors": [2, 3], "defaults": {"balcony": true, "lanterns": true, "eaveCurve": 0.8}, "build": "hallprops", "options": {"props": [["tree", -0.85, 1.2, "#b46a8a"], ["well", 0.7, 1.6]]}},
	{"id": "wx-thatched-cottage", "category": "dwelling", "names": {"zh": "茅屋", "en": "Thatched cottage", "ja": "茅葺き小屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [5, 7], "d": [4, 6], "floors": [1, 1], "defaults": {"tile": "#a88b55", "columns": false, "windows": 1, "plinth": 0.2, "eaveCurve": 0.1}, "build": "hallprops", "options": {"hall": {"porch": false}, "props": [["hay", -0.8, 1.2], ["woodpile", 0.6, 1.0], ["fence", 0.0, 2.2]]}},
	{"id": "wx-mountain-shrine", "category": "sacred", "names": {"zh": "山神庙", "en": "Mountain god shrine", "ja": "山神の祠"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [3, 5], "d": [3, 4], "floors": [1, 1], "defaults": {"plinth": 0.4, "columns": false, "windows": 0}, "build": "hallprops", "options": {"hall": {"porch": false}, "props": [["tree", 1.6, 0.0, "#3f6a3a"], ["rocks", -1.5, 0.4], ["censer", 0.0, 1.0]]}},
	{"id": "wx-tulou", "category": "dwelling", "names": {"zh": "土楼", "en": "Round earth house", "ja": "円形土楼"}, "plot": true, "roofs": ["xieshan", "yingshan"], "w": [16, 24], "d": [16, 24], "floors": [3, 4], "defaults": {"wall": "#c9a77c", "floorHeight": 2.8, "columns": false}, "build": "tulou"},
	{"id": "wx-cave-dwelling", "category": "dwelling", "names": {"zh": "窑洞", "en": "Cave dwelling", "ja": "窰洞"}, "plot": true, "roofs": ["flat"], "w": [9, 14], "d": [7, 10], "floors": [1, 1], "defaults": {"wall": "#d8c3a0", "trim": "#6c4a35"}, "build": "cave"},
	{"id": "wx-huizhou-house", "category": "dwelling", "names": {"zh": "徽派民居", "en": "Huizhou house", "ja": "徽州民家"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 12], "d": [7, 10], "floors": [1, 2], "defaults": {"wall": "#f2efe8", "tile": "#3a3d42", "columns": false, "windows": 2}, "build": "huizhou"},
	{"id": "wx-bamboo-house", "category": "dwelling", "names": {"zh": "竹楼", "en": "Bamboo house", "ja": "竹の高床家"}, "plot": true, "roofs": ["xieshan"], "w": [6, 9], "d": [5, 7], "floors": [1, 1], "defaults": {"roofPitch": 1.1, "tile": "#8a7a4e", "wall": "#c8b07a", "trim": "#7a6a3a", "columns": false}, "build": "bamboo"},
	{"id": "wx-noodle-stall", "category": "shop", "names": {"zh": "面摊", "en": "Noodle stall", "ja": "麺屋台"}, "plot": true, "roofs": ["shed"], "w": [3, 5], "d": [2.5, 3.5], "floors": [1, 1], "defaults": {"accent": "#b8322a"}, "build": "stalls", "options": {"count": 1, "goods": ["stove"], "extras": [["table", -0.4, 1.4], ["table", 0.5, 2.4]]}},
	{"id": "wx-market-stalls", "category": "shop", "names": {"zh": "市集摊位", "en": "Market stalls", "ja": "市場の屋台"}, "plot": true, "roofs": ["shed"], "w": [8, 15], "d": [3, 4], "floors": [1, 1], "defaults": {}, "build": "stalls", "options": {"count": 0, "goods": ["sacks", "jars", "crates", "cloth", "shelf"], "extras": []}},
	{"id": "wx-tea-stall", "category": "inn", "names": {"zh": "茶摊", "en": "Roadside tea stall", "ja": "茶店の屋台"}, "plot": true, "roofs": ["shed"], "w": [3, 5], "d": [2.5, 3.5], "floors": [1, 1], "defaults": {"accent": "#3d6c6a"}, "build": "stalls", "options": {"count": 1, "goods": ["jars"], "extras": [["table", 0.0, 1.6], ["flag", 1.1, 0.4, "#3d6c6a"]]}},
	{"id": "wx-kiln", "category": "workshop", "names": {"zh": "龙窑", "en": "Dragon kiln", "ja": "登り窯"}, "plot": true, "roofs": ["flat"], "w": [10, 16], "d": [3, 5], "floors": [1, 1], "defaults": {"wall": "#c08a62"}, "build": "kiln"},
	{"id": "wx-buddha-hall", "category": "sacred", "names": {"zh": "大雄宝殿", "en": "Great Buddha hall", "ja": "大雄宝殿"}, "plot": true, "roofs": ["wudian", "xieshan"], "w": [14, 20], "d": [10, 14], "floors": [1, 1], "defaults": {"doubleEave": true, "plinth": 0.6, "floorHeight": 4.4, "sign": true, "wall": "#b8473a", "tile": "#c49a3a"}, "build": "buddha"},
	{"id": "wx-confucian-temple", "category": "civic", "names": {"zh": "文庙", "en": "Confucian temple", "ja": "孔子廟"}, "plot": true, "roofs": ["xieshan", "wudian"], "w": [14, 20], "d": [16, 22], "floors": [1, 1], "defaults": {"sign": true, "plinth": 0.6, "tile": "#3f6f5f"}, "build": "confucian"},
	{"id": "wx-dharani-pillar", "category": "sacred", "names": {"zh": "经幢", "en": "Dharani pillar", "ja": "経幢"}, "plot": false, "roofs": ["flat"], "w": [2.5, 4], "d": [2.5, 4], "floors": [1, 3], "defaults": {}, "build": "dharani"},
	{"id": "wx-pagoda-hex", "category": "sacred", "names": {"zh": "六角塔", "en": "Hexagonal pagoda", "ja": "六角塔"}, "plot": false, "roofs": ["cuanjian"], "w": [5, 7], "d": [5, 7], "floors": [5, 7], "defaults": {"floorHeight": 3.0}, "build": "pagoda6"},
	{"id": "wx-pagoda-dense", "category": "sacred", "names": {"zh": "密檐塔", "en": "Dense-eave pagoda", "ja": "密檐塔"}, "plot": false, "roofs": ["cuanjian"], "w": [5, 7], "d": [5, 7], "floors": [3, 7], "defaults": {"floorHeight": 3.0, "wall": "#d9cbb2"}, "build": "densepagoda"},
	{"id": "wx-pagoda-wood", "category": "sacred", "names": {"zh": "木塔", "en": "Timber pagoda", "ja": "木造の塔"}, "plot": false, "roofs": ["cuanjian"], "w": [6, 9], "d": [6, 9], "floors": [4, 6], "defaults": {"floorHeight": 3.2, "eaveCurve": 0.7}, "build": "woodpagoda"},
	{"id": "wx-pailou-grand", "category": "civic", "names": {"zh": "五间牌楼", "en": "Grand five-bay archway", "ja": "五間牌楼"}, "plot": false, "roofs": ["wudian", "xieshan"], "w": [14, 20], "d": [1.5, 2.5], "floors": [1, 1], "defaults": {"sign": true, "floorHeight": 3.6}, "build": "grandpailou"},
	{"id": "wx-stone-pailou", "category": "civic", "names": {"zh": "石牌坊", "en": "Stone memorial archway", "ja": "石の牌坊"}, "plot": false, "roofs": ["wudian", "xieshan"], "w": [6, 12], "d": [1.5, 2], "floors": [1, 1], "defaults": {"columns": false, "sign": true, "floorHeight": 3.4, "tile": "#85817a", "accent": "#a29d92", "trim": "#9b968b"}, "build": "stonepailou"},
	{"id": "wx-lingxing-gate", "category": "civic", "names": {"zh": "棂星门", "en": "Lattice star gate", "ja": "櫺星門"}, "plot": false, "roofs": ["flat"], "w": [8, 14], "d": [1.5, 2.5], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "lingxing"},
	{"id": "wx-screen-wall", "category": "civic", "names": {"zh": "照壁", "en": "Spirit screen wall", "ja": "影壁"}, "plot": false, "roofs": ["yingshan", "xieshan", "wudian"], "w": [6, 12], "d": [1.5, 2.5], "floors": [1, 1], "defaults": {"wall": "#b8473a", "accent": "#3d6c6a"}, "build": "screenwall"},
	{"id": "wx-barbican", "category": "defense", "names": {"zh": "瓮城", "en": "Barbican", "ja": "甕城"}, "plot": false, "roofs": ["xieshan", "wudian"], "w": [16, 24], "d": [9, 13], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "barbican"},
	{"id": "wx-wall-corner", "category": "defense", "names": {"zh": "城墙转角", "en": "City wall corner", "ja": "城壁の隅"}, "plot": false, "roofs": ["xieshan", "cuanjian"], "w": [8, 14], "d": [8, 14], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "wallcorner"},
	{"id": "wx-bastion", "category": "defense", "names": {"zh": "马面", "en": "Wall bastion", "ja": "馬面"}, "plot": false, "roofs": ["xieshan", "yingshan"], "w": [10, 18], "d": [5, 8], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "bastion"},
	{"id": "wx-stockade-gate", "category": "defense", "names": {"zh": "寨门", "en": "Stockade gate", "ja": "砦の門"}, "plot": false, "roofs": ["yingshan", "xieshan"], "w": [10, 18], "d": [2, 3], "floors": [1, 1], "defaults": {"floorHeight": 2.6, "accent": "#9c3b2c"}, "build": "stockade"},
	{"id": "wx-reviewing-stand", "category": "defense", "names": {"zh": "点将台", "en": "Reviewing stand", "ja": "閲兵台"}, "plot": false, "roofs": ["xieshan", "cuanjian"], "w": [8, 12], "d": [8, 12], "floors": [1, 1], "defaults": {"floorHeight": 3.0}, "build": "reviewing"},
	{"id": "wx-stable", "category": "workshop", "names": {"zh": "马厩", "en": "Stable", "ja": "厩舎"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [10, 16], "d": [4, 6], "floors": [1, 1], "defaults": {"columns": false}, "build": "stable"},
	{"id": "wx-slab-bridge", "category": "bridge", "names": {"zh": "石平桥", "en": "Stone slab bridge", "ja": "石の平橋"}, "plot": false, "roofs": ["flat"], "w": [8, 16], "d": [2, 4], "floors": [1, 1], "defaults": {}, "build": "slabbridge"},
	{"id": "wx-zigzag-bridge", "category": "bridge", "names": {"zh": "九曲桥", "en": "Zigzag bridge", "ja": "九曲橋"}, "plot": false, "roofs": ["flat"], "w": [10, 18], "d": [5, 9], "floors": [1, 1], "defaults": {}, "build": "zigzag"},
	{"id": "wx-rope-bridge", "category": "bridge", "names": {"zh": "索桥", "en": "Rope bridge", "ja": "吊り橋"}, "plot": false, "roofs": ["flat"], "w": [10, 20], "d": [1.5, 2.5], "floors": [1, 1], "defaults": {}, "build": "ropebridge"},
	{"id": "wx-pavilion-bridge", "category": "bridge", "names": {"zh": "亭桥", "en": "Pavilion bridge", "ja": "亭橋"}, "plot": false, "roofs": ["cuanjian"], "w": [10, 16], "d": [3, 5], "floors": [1, 1], "defaults": {"eaveCurve": 0.8, "floorHeight": 2.8}, "build": "pavilionbridge"},
	{"id": "wx-multi-arch-bridge", "category": "bridge", "names": {"zh": "多孔石拱桥", "en": "Multi-arch bridge", "ja": "多連アーチ橋"}, "plot": false, "roofs": ["flat"], "w": [16, 24], "d": [4, 6], "floors": [1, 1], "defaults": {}, "build": "multiarch"},
	{"id": "wx-rockery", "category": "civic", "names": {"zh": "假山", "en": "Garden rockery", "ja": "築山"}, "plot": false, "roofs": ["cuanjian"], "w": [6, 10], "d": [5, 8], "floors": [1, 2], "defaults": {"columns": true, "floorHeight": 2.6}, "build": "rockery"},
	{"id": "wx-moon-gate", "category": "civic", "names": {"zh": "月洞门", "en": "Moon gate wall", "ja": "月洞門"}, "plot": false, "roofs": ["yingshan", "xieshan"], "w": [6, 12], "d": [1.5, 2], "floors": [1, 1], "defaults": {"wall": "#f2efe8", "tile": "#3a3d42"}, "build": "moongate"},
	{"id": "wx-stone-boat", "category": "water", "names": {"zh": "石舫", "en": "Stone boat", "ja": "石の船"}, "plot": false, "roofs": ["xieshan", "yingshan"], "w": [10, 16], "d": [3.5, 5], "floors": [1, 2], "defaults": {"columns": true}, "build": "stoneboat"},
	{"id": "wx-pergola", "category": "civic", "names": {"zh": "花架", "en": "Wisteria pergola", "ja": "藤棚"}, "plot": false, "roofs": ["flat"], "w": [6, 12], "d": [2.4, 3.5], "floors": [1, 1], "defaults": {}, "build": "pergola"},
	{"id": "wx-ferry", "category": "water", "names": {"zh": "渡口", "en": "Ferry landing", "ja": "渡し場"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [8, 12], "d": [8, 12], "floors": [1, 1], "defaults": {}, "build": "ferry"},
	{"id": "wx-fishing-hut", "category": "water", "names": {"zh": "渔家", "en": "Fisher’s hut", "ja": "漁師の小屋"}, "plot": true, "roofs": ["yingshan", "xieshan"], "w": [6, 9], "d": [6, 9], "floors": [1, 1], "defaults": {"columns": false}, "build": "fishinghut"},
]


## Parts of the builder `key` (with the class's options) for a build context.
static func build(key: String, ctx: Dictionary, options := {}) -> Array:
	var p: Dictionary = ctx["p"]
	match key:
		"hallprops": return Props.hall_props(ctx, options)
		"stalls": return _stalls(ctx, options)
		"tulou": return _tulou(ctx)
		"cave": return _cave_dwelling(ctx)
		"huizhou": return _huizhou_house(ctx)
		"bamboo": return _bamboo_house(ctx)
		"kiln": return _kiln(ctx)
		"buddha": return _buddha_hall(ctx)
		"confucian": return _confucian_temple(ctx)
		"dharani": return _dharani_pillar(p)
		"pagoda6": return Wuxia._pagoda(p, 6)
		"densepagoda": return _dense_pagoda(p)
		"woodpagoda": return _wood_pagoda(p)
		"grandpailou": return _grand_pailou(ctx)
		"stonepailou": return _stone_pailou(ctx)
		"lingxing": return _lingxing_gate(ctx)
		"screenwall": return _screen_wall(p)
	return Works.build(key, ctx)


static func _tulou(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var r := C.at_least(minf(p["width"], p["depth"]) / 2.0, 1.5)
	var t := C.clampf2(r * 0.18, 0.6, 2.4)
	var h: float = p["floors"] * p["floorHeight"]
	var chord := 2.0 * r * sin(PI / SEGMENTS)
	var mid := r - t / 2.0
	var gate := minf(2.6, h - 0.4)
	var rise := C.clampf2(t * p["roofPitch"] * 0.6, 0.3, 2.0)
	var parts := [Kit.shaped("cylinder", "Court", 0.0, 0.05, 0.0, 2.0 * (r - t), 0.1, 2.0 * (r - t), C.PAVING, {"segments": SEGMENTS})]
	for k in SEGMENTS:
		var a := k * PI * 2.0 / SEGMENTS
		var s := sin(a)
		var c := cos(a)
		if k == 0:
			parts.append(Kit.box("GateLintel", 0.0, gate + (h - gate) / 2.0, mid, chord + 0.1, C.at_least(h - gate), t, p["wall"], {"solid": true, "role": "wall"}))
		else:
			parts.append(Kit.box("Ring%d" % k, s * mid, h / 2.0, c * mid, chord + 0.1, h, t, p["wall"], {"ry": a, "solid": true, "role": "wall"}))
		for f in range(1, int(p["floors"])):
			if k % 2 == 0 and k > 0:
				parts.append(Kit.box("Window%d_%d" % [k, f], s * (r + 0.02), (f + 0.55) * p["floorHeight"], c * (r + 0.02), 0.5, 0.7, 0.06, Kit.DARK, {"ry": a}))
		parts.append(Kit.beam("Eave%d" % k, [s * (r - t - 0.4), h + rise, c * (r - t - 0.4)], [s * (r + 0.8), h - 0.1, c * (r + 0.8)], chord * 1.25, 0.2, p["tile"]))
	parts.append_array(Bodies.door("Gate", "double", 0.0, r - 0.05, 0.0, 1.0, Kit.shade(p["trim"], -0.2)))
	if r - t > 3.0:
		var hall_params := {"width": (r - t) * 0.9, "depth": (r - t) * 0.6, "floors": 1, "plinth": 0.3, "balcony": false, "sign": false}
		parts.append_array(C.hall(C.with_params(ctx, hall_params), {"prefix": "Hall", "porch": false}))
	return parts


static func _cave_dwelling(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var h := C.clampf2(p["floorHeight"] * 1.3, 3.0, 6.0)
	var bank_d := C.at_least(d * 0.6, 1.0)
	var front := -d / 2.0 + bank_d
	var count := int(C.clampf2(Kit.js_round(w / 3.5), 1, 5))
	var spacing := w / count
	var arch_w := C.clampf2(spacing * 0.7, 0.6, 3.0)
	var arch_h := h * 0.6
	var parts := [
		Kit.box("Bank", 0.0, (h + 1.0) / 2.0, -d / 2.0 + bank_d / 2.0, w, h + 1.0, bank_d, LOESS, {"solid": true, "role": "wall"}),
		Kit.box("Parapet", 0.0, h + 1.25, front - 0.2, w, 0.5, 0.4, Kit.shade(LOESS, -0.1)),
	]
	for i in count:
		var x := -w / 2.0 + (i + 0.5) * spacing
		parts.append(Kit.box("Facade%d" % i, x, arch_h / 2.0, front + 0.06, arch_w, arch_h, 0.12, p["wall"], {"role": "wall"}))
		parts.append(Kit.shaped("cylinder", "Arch%d" % i, x, arch_h, front + 0.06, arch_w, 0.12, arch_w, p["wall"], {"segments": 12, "rx": PI / 2.0}))
		parts.append_array(Bodies.door("Door%d" % i, "plain", x, front + 0.13, 0.0, 0.9, Kit.shade(p["trim"], -0.2)))
		parts.append(Kit.box("Fanlight%d" % i, x, arch_h * 1.05, front + 0.14, arch_w * 0.6, arch_h * 0.25, 0.04, Kit.PAPER, {"role": "glow"}))
	var piece := C.at_least(w / 2.0 - 1.0)
	for s: float in [-1.0, 1.0]:
		parts.append(Kit.box("YardWall" + C.side_name(s), s * (1.0 + piece / 2.0), 0.9, d / 2.0 - 0.2, piece, 1.8, 0.4, Kit.shade(LOESS, 0.1), {"solid": true}))
	return parts


static func _huizhou_house(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var top: float = p["plinth"] + p["floors"] * p["floorHeight"]
	var parts := C.hall(C.with_params(ctx, {"columns": false, "balcony": false}), {"porch": false})
	for side: float in [-1.0, 1.0]:
		for s in 3:
			var name := "HorseHead%s%d" % [C.side_name(side), s]
			var length := d * (1.0 - s * 0.3) + 0.6
			var y := top - 0.4 + s * 0.9 + 0.45
			parts.append(Kit.box(name, side * (w / 2.0 + 0.1), y, 0.0, 0.3, 0.9, length, p["wall"], {"solid": s == 0, "role": "wall"}))
			parts.append(Kit.box(name + "Cap", side * (w / 2.0 + 0.1), y + 0.5, 0.0, 0.5, 0.12, length + 0.2, p["tile"]))
	parts.append(Kit.box("DoorHood", 0.0, p["plinth"] + 2.9, d / 2.0 + 0.35, 2.2, 0.15, 0.7, p["tile"]))
	return parts


static func _bamboo_house(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var lift := C.clampf2(p["floorHeight"] * 0.5, 1.0, 2.2)
	var bamboo := Kit.shade(p["trim"], 0.25)
	var parts := Kit.translate(C.hall(C.with_params(ctx, {"plinth": 0.1, "columns": false, "balcony": false}), {"porch": false}), 0.0, lift, 0.0)
	var cols := int(C.clampf2(Kit.js_round(w / 2.0), 1, 8))
	var span := w + 0.4
	for i in cols + 1:
		for row: Array in [[0, -d / 2.0 - 0.2], [1, d / 2.0 + 1.4]]:
			parts.append(Kit.column("Post%d_%d" % [i, row[0]], -span / 2.0 + i * span / cols, row[1], 0.0, lift, 0.16, bamboo, {"solid": true}))
	parts.append(Kit.box("Deck", 0.0, lift - 0.06, 0.6, w + 0.6, 0.12, d + 1.8, Kit.shade(bamboo, -0.2), {"solid": true}))
	parts.append_array(Kit.railing("Veranda", [-(w / 2.0 + 0.3), d / 2.0 + 1.45], [w / 2.0 + 0.3, d / 2.0 + 1.45], lift, 0.9, bamboo, 0.8))
	parts.append(Kit.beam("Ladder", [w / 2.0 + 1.6, 0.0, d / 2.0 + 1.0], [w / 2.0 + 0.25, lift, d / 2.0 + 1.0], 0.6, 0.1, bamboo))
	return parts


## Open market stalls side by side. Options: count (0 fits the width), goods (prop kinds), extras ([kind, u, dz, colour?]).
static func _stalls(ctx: Dictionary, o: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var count: int = o.get("count", 0)
	if count == 0:
		count = int(C.clampf2(Kit.js_round(w / 3.0), 1, 6))
	var sw := w / count
	var ph := C.clampf2(p["floorHeight"] * 0.8, 2.2, 3.2)
	var wood := C.timber(p)
	var goods: Array = o.get("goods", ["crates"])
	var parts := []
	for i in count:
		var x := -w / 2.0 + (i + 0.5) * sw
		for row: Array in [[0, -d / 2.0, ph + 0.5], [1, d / 2.0, ph]]:
			for s: float in [-1.0, 1.0]:
				parts.append(Kit.column("Post%d%d%s" % [i, row[0], C.side_name(s)], x + s * C.at_least(sw / 2.0 - 0.1), row[1], 0.0, row[2], 0.12, wood))
		var cloth: String = p["accent"] if i % 2 == 1 else Kit.shade(p["accent"], 0.3)
		parts.append(Kit.beam("Awning%d" % i, [x, ph + 0.55, -d / 2.0 - 0.1], [x, ph + 0.05, d / 2.0 + 0.4], C.at_least(sw - 0.1), 0.06, cloth))
		parts.append(Kit.box("Counter%d" % i, x, 0.45, d / 2.0 - 0.4, C.at_least(sw - 0.4), 0.9, 0.5, Kit.shade(p["trim"], -0.1), {"solid": true}))
		parts.append_array(Props.prop(goods[i % goods.size()], "Goods%d" % i, x, -d / 4.0, p))
	var extras: Array = o.get("extras", [])
	for i in extras.size():
		var spec: Array = extras[i]
		var color: String = spec[3] if spec.size() > 3 else ""
		parts.append_array(Props.prop(spec[0], "E%d%s" % [i, spec[0]], float(spec[1]) * w / 2.0, d / 2.0 + float(spec[2]), p, color))
	return parts


static func _kiln(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var n := int(C.clampf2(Kit.js_round(w / 2.5), 2, 10))
	var seg := w / n
	var rise := C.clampf2(p["floorHeight"] * 0.12, 0.2, 0.6)
	var kd := C.clampf2(d * 0.7, 1.0, 3.5)
	var brick := Kit.shade(p["wall"], -0.25)
	var parts := []
	for i in n:
		var x := -w / 2.0 + (i + 0.5) * seg
		var y0 := i * rise
		parts.append(Kit.box("Mound%d" % i, x, (y0 + 0.2) / 2.0, 0.0, seg + 0.02, y0 + 0.2, kd + 0.6, Kit.shade(p["wall"], -0.4), {"solid": true}))
		parts.append(Kit.shaped("cylinder", "Vault%d" % i, x, y0 + 0.2, 0.0, kd, seg + 0.05, kd, brick, {"segments": 12, "rz": PI / 2.0, "solid": true}))
		parts.append(Kit.box("Port%d" % i, x, y0 + 0.35, kd / 2.0 + 0.02, 0.3, 0.3, 0.05, "#e2672c", {"role": "glow"}))
	parts.append(Kit.column("Flue", w / 2.0 + 0.4, 0.0, n * rise, C.clampf2(p["floorHeight"] * 1.2, 2.5, 6.0), 0.8, C.masonry(p), {"solid": true}))
	parts.append(Kit.box("Mouth", -w / 2.0 - 0.1, 0.4, 0.0, 0.2, 0.7, 0.8, Kit.DARK))
	parts.append_array(Props.prop("woodpile", "Wood", -w / 2.0 - 1.2, d / 2.0 + 0.6, p))
	return parts


static func _buddha_hall(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var h := C.clampf2(p["plinth"] * 1.5 + 0.6, 0.8, 3.0)
	var tw: float = p["width"] + 4.0
	var td: float = p["depth"] + 4.0
	var stair_end := td / 2.0 + h * 1.6
	var parts := [Kit.box("Terrace", 0.0, h / 2.0, 0.0, tw, h, td, Kit.STONE, {"solid": true})]
	parts.append_array(Kit.railing("BalusL", [-tw / 2.0, -td / 2.0], [-tw / 2.0, td / 2.0], h, 0.7, BALUSTRADE, 1.0))
	parts.append_array(Kit.railing("BalusR", [tw / 2.0, -td / 2.0], [tw / 2.0, td / 2.0], h, 0.7, BALUSTRADE, 1.0))
	parts.append_array(Kit.railing("BalusB", [-tw / 2.0, -td / 2.0], [tw / 2.0, -td / 2.0], h, 0.7, BALUSTRADE, 1.0))
	for s: float in [-1.0, 1.0]:
		parts.append_array(Kit.railing("BalusF" + C.side_name(s), [s * tw / 2.0, td / 2.0], [s * 1.8, td / 2.0], h, 0.7, BALUSTRADE, 1.0))
	parts.append(Kit.beam("Stair", [0.0, 0.0, stair_end], [0.0, h, td / 2.0], 3.0, 0.2, Kit.STONE, {"solid": true}))
	parts.append_array(Kit.translate(C.hall(C.with_params(ctx, {"balcony": false}), {"bays": 7}), 0.0, h, 0.0))
	parts.append_array(Props.prop("censer", "Censer", 0.0, stair_end + 1.6, p))
	parts.append_array(Props.prop("lantern", "LanternL", -2.4, stair_end + 1.0, p) + Props.prop("lantern", "LanternR", 2.4, stair_end + 1.0, p))
	return parts


static func _lingxing_gate(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var n := int(C.clampf2(Kit.js_round(w / 3.0), 1, 6))
	var bay := w / n
	var post_h := C.clampf2(p["floorHeight"] * 1.4, 3.0, 7.0)
	var parts := []
	for i in n + 1:
		var x := -w / 2.0 + i * bay
		parts.append(Kit.box("Post%d" % i, x, post_h / 2.0, 0.0, 0.45, post_h, 0.45, Kit.STONE, {"solid": true}))
		parts.append(Kit.shaped("cylinder", "Cloud%d" % i, x, post_h + 0.3, 0.0, 0.8, 0.6, 0.8, Kit.shade(Kit.STONE, 0.1), {"segments": 8, "top": 0.7}))
	for i in n:
		var x := -w / 2.0 + (i + 0.5) * bay
		parts.append(Kit.box("Lintel%d" % i, x, post_h * 0.8, 0.0, C.at_least(bay - 0.45), 0.3, 0.3, p["accent"]))
		parts.append(Kit.box("Gate%d" % i, x, post_h * 0.38, 0.0, C.at_least(bay - 0.6), post_h * 0.62, 0.08, p["trim"]))
		parts.append(Kit.box("GateBar%d" % i, x, post_h * 0.5, 0.05, C.at_least(bay - 0.6), 0.08, 0.04, Kit.DARK))
	return parts


static func _confucian_temple(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var d: float = p["depth"]
	var hall_d := C.clampf2(d * 0.35, 2.0, 7.0)
	var hall_w := C.clampf2(w * 0.7, 2.0, w)
	var pond_z := d / 2.0 - 3.0
	var pond_w := C.clampf2(w * 0.5, 1.0, 8.0)
	var hall := C.hall(C.with_params(ctx, {"depth": hall_d, "width": hall_w, "balcony": false}), {"bays": 5})
	var parts := [Kit.box("Court", 0.0, 0.05, d * 0.1, C.at_least(w - 0.8), 0.1, C.at_least(d * 0.5), C.PAVING)]
	parts.append_array(Kit.translate(hall, 0.0, 0.0, -d / 2.0 + hall_d / 2.0 + p["plinth"]))
	parts.append(Kit.shaped("cylinder", "PondRim", 0.0, 0.1, pond_z, pond_w + 0.4, 0.2, 2.8, Kit.STONE, {"segments": 16}))
	parts.append(Kit.shaped("cylinder", "PondWater", 0.0, 0.21, pond_z, pond_w, 0.04, 2.4, C.WATER, {"segments": 16}))
	parts.append(Kit.beam("PondBridgeA", [0.0, 0.2, pond_z - 1.6], [0.0, 0.7, pond_z], 1.4, 0.2, Kit.STONE))
	parts.append(Kit.beam("PondBridgeB", [0.0, 0.7, pond_z], [0.0, 0.2, pond_z + 1.6], 1.4, 0.2, Kit.STONE))
	var gate := _lingxing_gate(C.with_params(ctx, {"width": C.clampf2(w * 0.6, 2.0, 14.0)}))
	parts.append_array(Kit.translate(gate, 0.0, 0.0, d / 2.0 - 0.4, "Lingxing"))
	return parts


static func _dharani_pillar(p: Dictionary) -> Array:
	var s := C.clampf2(p["width"] * 0.3, 0.5, 2.0)
	var n := int(C.clampf2(p["floors"] + 2, 3, 8))
	var sh := C.clampf2(p["floorHeight"] * 0.45, 1.0, 2.2)
	var stone := Kit.shade(Kit.STONE, 0.05)
	var parts := [
		Kit.shaped("cylinder", "Base", 0.0, 0.4, 0.0, s * 2.2, 0.8, s * 2.2, Kit.STONE, {"segments": 8, "solid": true}),
		Kit.shaped("cylinder", "Lotus", 0.0, 1.0, 0.0, s * 1.6, 0.4, s * 1.6, stone, {"segments": 8, "top": 1.2}),
	]
	var y := 1.2
	for i in n:
		var k := 1.0 - i * 0.06
		parts.append(Kit.shaped("cylinder", "Shaft%d" % i, 0.0, y + sh / 2.0, 0.0, s * k, sh, s * k, stone, {"segments": 8, "solid": i == 0}))
		parts.append(Kit.shaped("cylinder", "Canopy%d" % i, 0.0, y + sh + 0.12, 0.0, s * 1.6 * k, 0.25, s * 1.6 * k, Kit.shade(Kit.STONE, -0.1), {"segments": 8, "top": 0.6}))
		y += sh + 0.25
	parts.append(Kit.shaped("dome", "Pearl", 0.0, y, 0.0, s * 0.6 + 0.2, s * 0.6 + 0.2, s * 0.6 + 0.2, Kit.GOLD, {"segments": 8}))
	return parts


static func _dense_pagoda(p: Dictionary) -> Array:
	var base := maxf(0.8, p["plinth"] * 1.5)
	var h1: float = p["floorHeight"] * 1.6
	var n := int(C.clampf2(p["floors"] + 6, 7, 15))
	var size: float = p["width"]
	var y := base + h1
	var q := PI / 4.0
	var parts := [
		Kit.shaped("cylinder", "Plinth", 0.0, base / 2.0, 0.0, (size + 2.0) * SQRT2, base, (size + 2.0) * SQRT2, Kit.STONE, {"segments": 4, "ry": q, "solid": true}),
		Kit.shaped("cylinder", "Tier0", 0.0, base + h1 / 2.0, 0.0, size * SQRT2, h1, size * SQRT2, p["wall"], {"segments": 4, "top": 0.96, "ry": q, "role": "wall", "solid": true}),
		Kit.box("Doorway", 0.0, base + h1 * 0.3, size * 0.49, size * 0.25, h1 * 0.55, 0.08, Kit.DARK),
	]
	for i in n:
		var ring := size + 1.2
		parts.append_array(Kit.straight([Kit.shaped("cylinder", "Eave%d" % i, 0.0, y + 0.15, 0.0, ring * SQRT2, 0.3, ring * SQRT2, p["tile"], {"segments": 4, "top": size / ring, "ry": q})]))
		# The ring is a square turned 45 degrees (corners on the axes, `size` from the centre); its sides lie 0.6 x sqrt(2) inside the rim.
		parts.append(Wuxia.tier_eave("Eave%dCurve" % i, Wuxia._polygon_corners(4, size, size, 0.0), y + 0.3, 0.6 * SQRT2, p, Kit.ornament_scale(size) * 0.6, false))
		size *= 0.95
		parts.append(Kit.shaped("cylinder", "Band%d" % i, 0.0, y + 0.525, 0.0, size * 0.92 * SQRT2, 0.45, size * 0.92 * SQRT2, p["wall"], {"segments": 4, "ry": q}))
		y += 0.75
	var top := Roofs.build_roof(p, "cuanjian", size, size, y, "Top", 4)
	parts.append_array(top["parts"])
	for i in 3:
		parts.append(Kit.shaped("cylinder", "SpireRing%d" % i, 0.0, top["top"] + 0.2 + i * 0.35, 0.0, 0.6 - i * 0.12, 0.12, 0.6 - i * 0.12, Kit.GOLD, {"segments": 8}))
	return parts


static func _wood_pagoda(p: Dictionary) -> Array:
	var tiers := int(C.clampf2(p["floors"], 3, 6))
	var base := maxf(0.6, p["plinth"])
	var spin := PI / 8.0
	var th: float = p["floorHeight"] * 0.9
	var parts := [Kit.shaped("cylinder", "Plinth", 0.0, base / 2.0, 0.0, p["width"] + 2.0, base, p["width"] + 2.0, Kit.STONE, {"segments": 8, "ry": spin, "solid": true})]
	var size: float = p["width"]
	var y := base
	for i in tiers:
		var deck := size + 1.2
		parts.append(Kit.shaped("cylinder", "Deck%d" % i, 0.0, y + 0.08, 0.0, deck, 0.15, deck, Kit.shade(p["trim"], -0.2), {"segments": 8, "ry": spin, "solid": i == 0}))
		parts.append(Kit.shaped("cylinder", "Tier%d" % i, 0.0, y + th / 2.0, 0.0, size, th, size, p["wall"], {"segments": 8, "top": 0.97, "ry": spin, "role": "wall", "solid": i == 0}))
		parts.append(Kit.shaped("cylinder", "Rail%d" % i, 0.0, y + 0.95, 0.0, deck - 0.1, 0.08, deck - 0.1, p["trim"], {"segments": 8, "ry": spin}))
		var corners := Wuxia._polygon_corners(8, deck / 2.0 - 0.15, deck / 2.0 - 0.15, spin)
		for k in corners.size():
			parts.append(Kit.column("Column%d_%d" % [i, k], corners[k][0], corners[k][1], y + 0.15, th - 0.15, 0.18, p["trim"]))
		var flare: float = 0.9 + p["eaveCurve"] * 0.5
		var ring := size + 2.0 * flare
		var scale := Kit.ornament_scale(size) * 0.8
		var eave := [Kit.shaped("cylinder", "Eave%d" % i, 0.0, y + th + 0.18, 0.0, ring, 0.36, ring, p["tile"], {"segments": 8, "top": size / ring, "ry": spin})]
		eave.append_array(Kit.flying_corners("Eave%d" % i, Wuxia._polygon_corners(8, ring / 2.0, ring / 2.0, spin), y + th, p["eaveCurve"], p["tile"], scale))
		parts.append_array(Kit.straight(eave))
		parts.append(Wuxia.tier_eave("Eave%dCurve" % i, Wuxia._polygon_corners(8, size / 2.0, size / 2.0, spin), y + th + 0.36, flare, p, scale))
		size *= 0.9
		y += th + 0.36
	parts.append_array(Kit.rotate_y(Roofs.build_roof(p, "cuanjian", size, size, y, "Top", 8)["parts"], spin))
	return parts


## Drum-shaped stones braced against both faces of each post at the given x positions.
static func _drum_stones(xs: Array) -> Array:
	var parts := []
	for i in xs.size():
		for s: float in [-1.0, 1.0]:
			parts.append(Kit.shaped("cylinder", "DrumStone%d%s" % [i, "F" if s > 0 else "B"], xs[i], 0.75, s * 0.95, 0.9, 0.3, 0.9, Kit.shade(Kit.STONE, 0.08),
				{"segments": 10, "rz": PI / 2.0}))
	return parts


static func _grand_pailou(ctx: Dictionary) -> Array:
	var p: Dictionary = ctx["p"]
	var w: float = p["width"]
	var bays := GRAND_RAISE.size()
	var bay := w / bays
	var height: float = p["floorHeight"] * 1.6
	var post: String = p["trim"] if p["columns"] else Kit.STONE
	var parts := []
	for i in bays + 1:
		parts.append(Kit.box("Post%d" % i, -w / 2.0 + i * bay, height / 2.0, 0.0, 0.55, height, 0.55, post, {"solid": true}))
	parts.append(Kit.box("BeamLower", 0.0, height * 0.66, 0.0, w + 0.4, 0.35, 0.4, p["accent"]))
	parts.append(Kit.box("BeamUpper", 0.0, height * 0.86, 0.0, w + 0.4, 0.4, 0.42, p["accent"]))
	if p["sign"]:
		parts.append(Kit.box("PlaqueFrame", 0.0, height * 0.76, 0.22, minf(2.4, bay * 0.8), 0.7, 0.06, Kit.GOLD))
		parts.append(Kit.box("Plaque", 0.0, height * 0.76, 0.26, minf(2.1, bay * 0.7), 0.5, 0.06, Kit.DARK))
	var bay_params: Dictionary = C.with_params(ctx, {"overhang": 0.35})["p"]
	var kind: String = "wudian" if p["roof"] == "cuanjian" else p["roof"]
	for i in bays:
		var raise: float = GRAND_RAISE[i]
		var r := Roofs.build_roof(bay_params, kind, bay - 0.2 + raise, 0.9, height + raise, "Bay%d" % i)
		parts.append_array(Kit.translate(r["parts"], -w / 2.0 + (i + 0.5) * bay, 0.0, 0.0))
	var xs := []
	for i in bays + 1:
		xs.append(-w / 2.0 + i * bay)
	parts.append_array(_drum_stones(xs))
	return parts


static func _stone_pailou(ctx: Dictionary) -> Array:
	var w: float = ctx["p"]["width"]
	var bays := 3 if w >= 8.0 else 1
	var xs := []
	for i in bays + 1:
		xs.append(-w / 2.0 + i * w / bays)
	return Wuxia._pailou(ctx) + _drum_stones(xs)


static func _screen_wall(p: Dictionary) -> Array:
	var w: float = p["width"]
	var t := C.clampf2(p["depth"] * 0.4, 0.5, 1.2)
	var h := C.clampf2(p["floorHeight"] * 1.1, 2.6, 5.5)
	var mid := 0.8 + h * 0.5
	var medallion := minf(h * 0.45, w * 0.4)
	var parts := [
		Kit.box("Base", 0.0, 0.4, 0.0, w + 0.4, 0.8, t + 0.3, Kit.STONE, {"solid": true}),
		Kit.box("Wall", 0.0, 0.8 + h / 2.0, 0.0, w, h, t, p["wall"], {"solid": true, "role": "wall"}),
		Kit.box("PanelF", 0.0, mid, t / 2.0 + 0.02, C.at_least(w * 0.6), h * 0.6, 0.04, p["accent"]),
		Kit.box("PanelB", 0.0, mid, -t / 2.0 - 0.02, C.at_least(w * 0.6), h * 0.6, 0.04, p["accent"]),
		Kit.shaped("cylinder", "Medallion", 0.0, mid, t / 2.0 + 0.05, medallion, 0.04, medallion, Kit.GOLD, {"segments": 12, "rx": PI / 2.0}),
	]
	parts.append_array(Roofs.build_roof(p, p["roof"], w + 0.2, t + 0.6, 0.8 + h)["parts"])
	return parts
