#!/usr/bin/env python3
# LOL.PS 추천 데이터 스냅샷 만들기(2026-12-17). 사이트는 data/lolps-<티어>.json만 읽는다(빌드 도구 없음 그대로).
# 패치가 바뀌면 Claude에게 'LOL.PS 갱신해줘'라고 하면 이 스크립트를 다시 돌린다. (curl 필요)
#   python3 tools/lolps_fetch.py            → 전 챔피언 · 에메랄드+/다이아+/마스터+ · 한국 서버
#   python3 tools/lolps_fetch.py 64 157     → 시험용(챔피언 번호 몇 개만, 파일은 안 씀)
# 받는 것: 챔피언·라인별 승률·픽률·밴률, 추천 빌드 2개(룬 페이지·스펠·신발·시작 아이템·코어), 스펠 조합 2개(픽률·승률), 3코어 3개, 신발 2개, 듀오 시너지 상위
import json, subprocess, sys, time, os
from concurrent.futures import ThreadPoolExecutor

BASE = 'https://lol.ps/api'
TIERS = {2: '에메랄드+', 13: '다이아+', 3: '마스터+'}
# LOL.PS 라인 번호 = 우리 LANES 순서와 같음(0 탑 1 정글 2 미드 3 원딜 4 서폿). 듀오 종류: 라인 → 듀오 번호, 듀오 번호 → {라인: 그 라인 챔피언이 championId1(1)·2(2)}
DUO_OF = {0: [2], 1: [1, 3], 2: [1], 3: [0], 4: [0, 3]}
DUO_POS = {0: {3: 2, 4: 1}, 1: {2: 2, 1: 1}, 2: {0: 2, 1: 1}, 3: {1: 2, 4: 1}}

def get(path, tries=4):
    for i in range(tries):
        try:
            out = subprocess.run(['curl', '-s', '--max-time', '25', '-A', 'Mozilla/5.0 (naejeon-snapshot)', BASE + path], capture_output=True, timeout=40).stdout
            return json.loads(out).get('data')
        except Exception:
            time.sleep(1.5 * (i + 1))
    return None

lst = lambda x: json.loads(x) if isinstance(x, str) else (x or [])
f2 = lambda x: round(float(x), 2) if x not in (None, '') else None

def build(b):
    return {'ru': [b['mainRuneCategory'], b['mainRune1'], b['mainRune2'], b['mainRune3'], b['mainRune4'], b['subRuneCategory'], b['subRune1'], b['subRune2'], b.get('statperk1Id') or 0, b.get('statperk2Id') or 0, b.get('statperk3Id') or 0],
            'sp': [b['spell1Id'], b['spell2Id']], 'wr': f2(b.get('runeTotalWinrate')), 'pr': f2(b.get('runeTotalPickrate')), 'n': b.get('runeTotalCount') or 0,
            'core': [int(x) for x in lst(b.get('coreItemIdList'))],
            'boots': b.get('shoesId') or 0, 'start': [x[0] if isinstance(x, list) else x for x in lst(b.get('startingItemIdList'))]}

def lane_data(cid, ver, tier, lane):
    S = get(f'/champ/{cid}/summary.json?region=0&version={ver}&tier={tier}&lane={lane}')
    if not S: return None, None
    s0 = S[0]
    L = s0['laneId']
    o = {'wr': f2(s0.get('winRate')), 'pr': f2(s0.get('pickRate')), 'br': f2(s0.get('banRate')), 'g': s0.get('count') or 0, 'tier': s0.get('psTier'),
         'b': [build(b) for b in sorted(S, key=lambda b: b.get('buildTypeId', 0))[:2]],
         'th': [[lst(s0[f'top{i}ThreeCoreIdList']), f2(s0.get(f'top{i}ThreeCorePickrate')), f2(s0.get(f'top{i}ThreeCoreWinrate'))] for i in (1, 2, 3) if s0.get(f'top{i}ThreeCoreIdList')]}
    lanes = [[s0.get(f'top{i}LaneId'), f2(s0.get(f'top{i}LaneRatio'))] for i in range(1, 6) if s0.get(f'top{i}LaneId') is not None]
    SI = get(f'/champ/{cid}/spellitem.json?region=0&version={ver}&tier={tier}&lane={L}') or {}
    sp = sorted(SI.get('spellWinrates') or [], key=lambda x: -(x.get('count') or 0))[:2]
    o['sp'] = [[x['spell1Id'], x['spell2Id'], f2(x['pickRate']), f2(x['winRate'])] for x in sp]
    sh = sorted((SI.get('itemWinrates') or {}).get('shoes') or [], key=lambda x: -(x.get('count') or 0))[:2]
    o['boots'] = [[x['itemId'], f2(x['pickRate']), f2(x['winRate'])] for x in sh]
    duo = []
    for t in DUO_OF.get(L, []):
        D = get(f'/lab/duo-list.json?region=0&version={ver}&tier={tier}&duo={t}&championId={cid}') or []
        plane = [k for k in DUO_POS[t] if k != L][0]
        for x in D[:6]:
            pid = x['championId1'] if x['championId2'] == cid else x['championId2']
            duo.append([pid, plane, f2(x['duoWinrate']), x.get('count') or 0])
    o['duo'] = sorted(duo, key=lambda d: -d[2])[:8]
    return L, (o, lanes)

def champ(cid, ver, tier):
    S = get(f'/champ/{cid}/summary.json?region=0&version={ver}&tier={tier}&lane=-1')  # 주 라인 알아내기(-1은 빌드가 하나만 와서 라인을 정해 다시 받음)
    if not S: return None
    L, r = lane_data(cid, ver, tier, S[0]['laneId'])
    if r is None: return None
    o, lanes = r
    out = {str(L): o}
    for ln, ratio in lanes:  # 두 번째 라인(15% 이상)도
        if ln != L and ratio and ratio >= 15:
            L2, r2 = lane_data(cid, ver, tier, ln)
            if r2 and L2 == ln: out[str(ln)] = r2[0]
    return {'lanes': [[a, b] for a, b in lanes if b and b >= 1], 'l': out}

def main():
    only = [int(x) for x in sys.argv[1:]]
    V = get('/info/all-version.json')[0]
    ver, patch = V['versionId'], V['description']
    src = get('/champion-search-source.json')
    names = {c['championId']: c['nameKr'] for c in src}
    ids = only or sorted(names)
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
    for tier, tname in TIERS.items():
        res = {}
        with ThreadPoolExecutor(4) as ex:
            for cid, r in zip(ids, ex.map(lambda c: champ(c, ver, tier), ids)):
                if r: res[names.get(cid, str(cid))] = {'id': cid, **r}
        doc = {'src': 'LOL.PS (lol.ps)', 'patch': patch, 'at': time.strftime('%Y-%m-%d'), 'tier': tier, 'tierName': tname, 'region': 'KR', 'names': {str(k): v for k, v in names.items()}, 'c': res}
        if only:
            print(json.dumps(res, ensure_ascii=False)[:2500]); continue
        os.makedirs(root, exist_ok=True)
        with open(os.path.join(root, f'lolps-{tier}.json'), 'w', encoding='utf-8') as f: json.dump(doc, f, ensure_ascii=False, separators=(',', ':'))
        print(tname, len(res), '챔피언', flush=True)
    if not only:
        import role_stats; role_stats.main()  # ORACLE 라인 기준 자료(js/roleps.js)도 새로

if __name__ == '__main__': main()
