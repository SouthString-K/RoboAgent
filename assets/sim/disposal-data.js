// Shared seated-handover poses to the corridor branch, then a 50 Hz physical continuation.
window.humanoidDisposalReplay = {
  "duration": 48.28,
  "fps": 25,
  "forkAt": 35.0,
  "fineAlignAt": 43.8,
  "releaseAt": 45.0,
  "completeAt": 46.04,
  "method": [
    "与递水共用起点、取物和走廊前段的记录，随后续仿至柱旁，由控制器对准桶口并张手投放。",
    "Shares the recorded start, pickup, and first corridor segment with water delivery. Simulation then continues to the pillar, where the controller aligns the bottle and releases it."
  ],
  "source": [
    "原记录续仿 · 控制器对准与释放",
    "Continued from recorded states · controller-guided alignment and release"
  ],
  "outcome": [
    "终态验证：瓶子在桶内稳定，机械手已脱离。",
    "Verified final state: the bottle settled in the bin and the hand disengaged."
  ],
  "chapters": [
    {
      "start": 0,
      "title": [
        "走向办公桌",
        "Approach"
      ],
      "detail": [
        "从递水任务相同的起点出发",
        "Start from the same pose as water delivery"
      ],
      "result": [
        "到达同一取物桌",
        "Reached the shared pickup desk"
      ]
    },
    {
      "start": 8.8,
      "title": [
        "识别与抓取",
        "Grasp"
      ],
      "detail": [
        "沿用递水任务实际记录的识别和抓取",
        "Replay the recorded water-delivery perception and grasp"
      ],
      "result": [
        "右手握持同一个蓝盖水瓶",
        "Right hand holds the same blue-cap bottle"
      ]
    },
    {
      "start": 25.32,
      "title": [
        "沿通道持瓶",
        "Carry"
      ],
      "detail": [
        "沿递水任务的共同走廊前段持瓶行走",
        "Carry the bottle along the shared corridor segment"
      ],
      "result": [
        "到达通向白柱的分岔位置",
        "Reached the branch toward the white pillar"
      ]
    },
    {
      "start": 35.0,
      "title": [
        "对准柱旁桶口",
        "Align"
      ],
      "detail": [
        "从分岔状态续仿，接近白柱并调整手臂",
        "Continue simulation from the branch, approach the pillar, and adjust the arm"
      ],
      "result": [
        "瓶体已对准柱旁回收桶",
        "Bottle aligned over the bin beside the pillar"
      ]
    },
    {
      "start": 45.0,
      "title": [
        "投放",
        "Release"
      ],
      "detail": [
        "保持手臂姿态，控制器张手释放",
        "Controller opens the hand while holding the arm pose"
      ],
      "result": [
        "瓶子在桶内稳定，机械手已脱离",
        "Bottle settled in the bin and the hand disengaged"
      ]
    }
  ],
  "poses": "v/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAH7cv/rbAIjcv/rZAKvcvvrXAKTcvvrUAG3cvvrQAPzcwPrLABHewPrGAMfdwPq/AA/dwPq5ANfcv/qzAD7dv/quAH/dv/qpADHdwPqjANTcwfqcAKPcwfqXAKrcwPqRAKXcwPqMAMjcwPqGAOXcwPqBAOPcwfp6AMbcwfp1AGvcwfpwAEvcwfpqAEDcwPplAIjcwPpfALDcwPpZAJzcwPpTAH3cwfpOACncwfpJABLcwPpDAAfcv/o+AEXcv/o3AGTcv/oyAGfcwPosAFjcwPonABvcwPoiABLcv/obABXcv/oVAFTcvvoQAG7cv/oLAG7cv/oFAFrcwPoAACDcv/r5/x3cv/r0/x7cvvru/1rcvvrp/3Dcvvrk/3Dcv/re/1ncv/rX/w3cv/rS/xHcvvrN/xPcvfrH/x/cvfrC/6Dbvfq9//favfq2/x3avfqx/xTZvPqt/7zXuvqo/w/WuPqk/+vUtvqh/2bTtfqe/6jRtPqc//jPtPqb/y/OtPqb/1nMtPqc/9HKtPqd/5XJs/qd/8THsvqc//TFsvqa/0rEr/qY/43DrPqX/6PCpfqV/+XAoPqU//i/m/qT/0bAlvqT/2jAkfqS/33AjPqS/1nAhvqT/xbAgfqU/zfAfPqW/2nAd/qX/3fAcvqY/zzAbfqY/xvAZ/qY/wbAY/qY/8O/XvqZ/4i/WfqZ/1u/VPqa/za/Ufqa/1i+TvqZ/4K9S/qY/768SfqY/227R/qZ/zu6Rfqa/7dFQvqb/6ZEQPqb/wNDPvqb/45BPfqZ/0NAO/qZ/zY/OvqY/yw+OfqY/+g8OPqZ/8c7N/qZ/+E6NfqZ/5w5NPqY/1M4M/qY/3g3M/qX/w02M/qX/wU1NPqY//QzNfqY/wQzNfqZ/+gxNfqZ/50wNPqY/xsvNPqY/zEuM/qY/yAtNPqY/zIsNfqY/y4rNvqY/x8qNvqY/9goNfqY/+YnNPqY/yInM/qX/8cmM/qX/1YmM/qX/xomNPqX/60lNfqX/1QlNfqX/9AkNPqX/3MkNPqX/4wkM/qX/5AkM/qX/78kNPqW/90kNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNfqW/6MkM/qW/+MkMvqX/5YkMvqY/5gkMvqZ/4gkMvqZ/3gkM/qa/3gkM/qa/5MkNPqb/48kNfqb/+ojNfqc/98iNPqc/w0jNfqc/yAjNfqc//siNPqc//QiMvqd/9MiMvqf/8YiM/qg/6siNPqg/+ciNfqh//EiNvqh/xkiNvqi/0QhNvqi/2khNvqi/2khN/qi/1QhNfqi/2shNPqj/yohNPql/x8hNfqm/wwhNvqm/0IhN/qn/0shOPqn/0EhOPqo/7oiN/qo/wckOPqn/xgkOPqn/wEkNfqn/+IjM/qn/ygkM/qm/0MkMfqn/yQkL/qr/9YkL/qy/8ckL/q4/xolLfq9/+8kLPrD/0AlLPrJ/3slLPrM/2ElKvrM/1UlKvrM/2QlLPrL/5slLPrL//8kK/rN/z8lKvrP/wQlKvrQ/8ckKvrQ/9IkKvrR//IkKvrS/54kK/rS/4gjLvrT/wQkL/rT/3YkLvrT/64kL/rS/8ckL/rS/8UkLfrS/+YkLPrT/8skLPrU/8UkLfrV/7kkLvrW/+4kL/rX/+0kL/rX/0UkL/rY/2ojMPrY/1EjLvrX/xAkLfrX/9kjLvrV/+QjL/rR//sjLfrN/7YjLfrK/xokL/rG/00kLvrF/wgkLfrE/04kLfrE/4wkLvrE/2ckLfrE/24kK/rF/z8kK/rH/x4kK/rI/+sjLPrJ/yIkLfrK/yYkLvrL/xokLvrL/w4kLvrL/wYkLvrL/98jLvrM/+oiL/rL/4AjL/rL/0YkLfrL/54kLvrK/7kkL/rL/wgkLvrM//MjLvrO/8wjLvrP/8EjLvrP/8YjLvrQ/7sjLvrR/4oiL/rR/wAjMPrR/8UjL/rR/6MjLvrR/30jLvrR/30jLfrR/5MjLfrR/7wjLfrR/9YjLfrR//cjLfrR/wskLfrR/x0kLfrR/zEkLfrR/zskLfrR/0QkLfrR/0ckLfrR/0gkLvrR/0UkLvrR/0MkLvrR/0MkLvrR/0ckLvrR/04kLvrQ/1IkLvrQ/1IkLvrQ/0okLvrQ/0IkLvrQ/zwkLvrP/0EkLvrP/0UkL/rO/zskL/rO/yYkL/rO//wjL/rN/+UjL/rN/9sjL/rN/+UjMPrN/+4jMPrO//AjMPrO/+gjMPrO/9MjMPrO/8YjMPrO/70jMPrP/7sjMPrP/74jMPrP/8QjMPrP/8gjMPrP/8wjMPrP/88jMPrP/9AjMPrP/9AjMPrP/9AjMPrP/9AjMPrP/9EjMPrP/9IjMPrP/9MjMPrP/9EjMPrP/9EjMPrP/9UjMPrP/9cjMPrP/94jMPrP/94jMPrP/9wjMPrP/9sjMPrP/9sjMPrP/+QjL/rP/+cjL/rP/+cjL/rP/+YjL/rP/+IjL/rP/94jL/rP/9kjL/rP/9EjLvrP/8ojLvrP/8UjLvrP/78jLvrP/7cjLvrP/6gjLvrP/6MjLvrP/5sjLvrP/48jLvrP/4kjLvrP/30jLvrP/3kjL/rP/3cjL/rP/3YjL/rP/3UjL/rO/3YjL/rO/3kjL/rO/38jL/rO/4MjL/rO/4kjL/rO/48jL/rO/5QjL/rO/5sjL/rO/5sjMPrO/54jMPrO/6EjMPrO/6QjMPrO/6MjMPrO/6YjMPrO/6cjMPrO/6YjMPrO/6YjMPrO/5sjMPrO/5cjMPrO/5ojMPrO/54jMPrO/6AjMPrO/58jMPrO/54jMPrO/5cjMPrO/50jMPrO/6gjMPrO/6sjMPrO/64jMPrO/7MjMPrO/7UjMPrO/7cjMPrO/74jMPrO/8IjMPrO/8cjMPrO/8sjMPrO/84jMPrN/9EjMPrN/9IjMPrN/9QjMPrN/9cjMPrN/9cjMPrN/9gjMPrN/9ojMPrN/+EjMPrO/+QjMPrO/+AjMPrO/90jMPrO/9sjMPrO/9ojMPrO/9ojMPrO/94jMPrO/+EjMPrO/+EjMPrO/+IjMPrO/+QjMPrO/+UjMPrO/+gjMPrO/+4jMPrO//EjMPrO//IjMPrO//UjMPrO/wMkMPrO/wgkMPrO/wckMPrO/wUkMPrO/wIkMPrO//4jMPrO//kjMPrO//cjL/rO//MjL/rO/+4jL/rO/+ojL/rO/+UjL/rO/+AjL/rO/9wjL/rO/9kjL/rO/9YjL/rO/9QjL/rO/9EjL/rO/8sjL/rO/8YjL/rO/8EjL/rO/7wjL/rO/7gjL/rO/7UjL/rO/7MjL/rO/7AjL/rO/68jL/rO/6gjL/rO/58jL/rO/44jL/rO/3YjLvrO/1gjLvrO/zgjLvrO/xwjLvrP/wcjLvrP//oiLvrP//wiLvrQ/wsjLvrQ/yUjLvrQ/0UjLvrQ/2kjLvrQ/4sjLvrQ/60jLvrQ/+kjLfrP/wMkLfrP/00kLfrP/wgkLfrO/8IjLfrN/4MjLfrN/3EjLfrM/3sjLfrL/5UjLfrK/58jLfrK/4IjLfrJ/1cjLvrI/wojLvrI/+siLfrH/94iLfrH/+kiLfrG//oiLfrG/xgjLfrF/xIjLfrE//4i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"
};
