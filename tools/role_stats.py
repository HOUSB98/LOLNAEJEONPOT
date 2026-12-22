#!/usr/bin/env python3
# 라인별 기준 자료 만들기(2026-12-22): data/lolps-2.json(LOL.PS 스냅샷)과 라이엇 Data Dragon 챔피언 분류로 js/roleps.js를 만든다.
# LOL.PS에 새로 접속하지 않는다(이미 받아 둔 파일만 읽음). lolps_fetch.py를 돌리면 끝에 저절로 실행된다.
import json, os, subprocess
from collections import defaultdict
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
get = lambda u: json.loads(subprocess.run(['curl', '-s', '--max-time', '30', u], capture_output=True, check=True).stdout)

def main():
    ver = get('https://ddragon.leagueoflegends.com/api/versions.json')[0]
    dd = {int(c['key']): c for c in get(f'https://ddragon.leagueoflegends.com/cdn/{ver}/data/ko_KR/champion.json')['data'].values()}
    ps = json.load(open(os.path.join(root, 'data', 'lolps-2.json'), encoding='utf-8'))
    cls, sp, w, g, champs = [defaultdict(float) for _ in range(5)], [defaultdict(float) for _ in range(5)], [0.0] * 5, [0] * 5, {}
    for name, c in ps['c'].items():
        k = dd.get(c['id'])
        if not k: print('분류 없음:', name); continue
        i = k['info']; champs[name] = [''.join(t[0] if t != 'Marksman' else 'R' for t in k['tags']), 1 if i['magic'] > i['attack'] else 0, {}]
        for l, o in c['l'].items():
            l, p = int(l), o['pr'] or 0
            champs[name][2][l] = [o['wr'], o['g']]
            w[l] += p; g[l] += o['g']; cls[l][k['tags'][0]] += p
            s = sum(x[2] for x in o['sp']) or 1
            for x in o['sp']:
                for z in x[:2]: sp[l][z] += p * x[2] / s
    top = lambda d, t, n: [[a, round(b / t * 100)] for a, b in sorted(d.items(), key=lambda x: -x[1])[:n]]
    doc = {'patch': ps['patch'], 'at': ps['at'], 'tier': ps['tierName'], 'dd': ver,
           'lane': [{'n': g[l], 'cls': top(cls[l], w[l], 3), 'sp': top({k: v for k, v in sp[l].items() if k != 4}, w[l], 2)} for l in range(5)], 'c': champs}
    with open(os.path.join(root, 'js', 'roleps.js'), 'w', encoding='utf-8') as f:
        f.write('// 자동 생성(tools/role_stats.py) — 직접 고치지 않는다. 출처: LOL.PS(lol.ps) 한국 스냅샷(승률·표본·스펠) · 라이엇 Data Dragon(챔피언 분류)\n'
                '// lane: 라인마다 표본 수 · 챔피언 분류 비율(픽률 가중 %) · 점멸을 뺀 소환사 주문 비율. c: 챔피언 → [분류(F 전사 T 탱커 M 마법사 A 암살자 R 원거리 S 서포터), 마법 피해 1, { 라인: [승률, 표본] }]\n'
                'export const RPS = ' + json.dumps(doc, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('js/roleps.js', len(champs), '챔피언')

if __name__ == '__main__': main()
