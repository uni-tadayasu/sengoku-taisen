/* 戦国VS: four supplied menu/daypart recordings, sixteen original written scores,
   and an offline Web Audio performance of those sixteen scores. */
(function (global) {
  'use strict';

  // Written phrases use eight straight or twelve compound subdivisions per
  // measure. A dash sustains the previous note and a dot leaves a breath.
  const SCORES = [
    {
      id:"town-dawn", name:"霞ヶ浦の渡し", scene:"town", tempo:82, root:60,
      lead:"flute", reply:"pluck", groove:"river", chords:"0M -5M 2m -7M -3m -5M -7sus 0M",
      description:"舟を漕ぐ箏の反復に朝の笛が乗り、渡し場に弦の響きが広がる。",
      tune:[
        ". . 4 - 2 0 7 -", "9 - - 7 5 - 0 -", "2 - 5 9 12 - 9 -", "11 - 7 - . 2 4 -",
        "12 - 7 9 . 4 7 -", "5 9 12 - 14 - 9 -", "7 - . 2 11 9 7 2", "4 2 0 - - - . ."]
    },
    {
      id:"castle-evening", name:"石垣の夕照", scene:"town", tempo:69, root:58,
      lead:"strings", reply:"flute", groove:"still", chords:"0m -2sus -4M 3M -5m -4M -2M 0m",
      description:"独奏チェロから始まり、対岸の笛とヴィオラが城影に長い弧を描く。",
      tune:[
        "3 - 5 7 - - . .", "2 - - . 5 - 7 -", "8 - 3 - . 7 8 -", "10 - 7 3 - - . .",
        "12 - - 10 8 - 5 -", "7 8 - - . 12 10 -", "5 - 2 - - 3 2 -", "7 3 0 - - - . ."]
    },
    {
      id:"fields-green", name:"水車と稲穂", scene:"town", tempo:99, root:62,
      lead:"pluck", reply:"flute", groove:"harvest", chords:"0M -3m -5M -7M 2m -5M -7M 0M",
      description:"水車が転がす三連の拍子。笛と箏が短い旋律を渡し、実りの祝いへ入る。",
      tune:[
        "0 - 4 7 . 4 2 - 0 4 - 7", "9 - . 12 9 7 4 - . 2 - .", "5 9 - 12 . 9 5 - 2 0 - .", "7 - - 2 - . 4 2 0 2 - .",
        "2 - 5 9 12 14 9 - - 5 9 -", "12 9 5 9 - . 14 - 12 9 - .", "11 7 2 7 - 9 11 - 14 11 7 -", "4 - 7 2 4 2 0 - - . . ."]
    },
    {
      id:"market-breeze", name:"染物横町の手拍子", scene:"town", tempo:112, root:64,
      lead:"shamisen", reply:"bell", groove:"market", chords:"0m -5m -2M 0m 3M -4M -2M 0open",
      description:"染物の店先を抜ける三味線。木片、鈴、小鼓の裏拍が一つずつ加わる。",
      tune:[
        ". 3 2 . 0 7 3 .", "5 0 . 5 8 . 5 7", ". 2 5 . 10 7 . 5", "3 0 3 7 . 3 2 .",
        "7 10 . 15 10 7 . 3", "8 . 12 8 . 7 3 5", "2 5 . 10 7 2 5 .", "3 2 7 . 0 - . ."]
    },
    {
      id:"world-march", name:"旌旗越ゆる稜線", scene:"world", tempo:88, root:60,
      lead:"brass", reply:"flute", groove:"procession", chords:"0m -2M -4M 3M -5m 3M -2sus 0open",
      description:"山の稜線をまたぐ二本の角笛。低弦の行進を背に、遠い谷から笛が返す。",
      tune:[
        "7 - 0 - - 3 7 10", "5 - . 2 5 - 7 -", "8 - 12 8 3 - 7 -", "10 7 3 - - . 5 -",
        "5 8 12 - 17 - 12 8", "15 - - 14 10 7 3 -", "10 - 5 - 2 5 7 -", "3 - 7 2 0 - - ."]
    },
    {
      id:"mountain-road", name:"鳴らぬ峠の鈴", scene:"world", tempo:74, root:61,
      lead:"flute", reply:"bell", groove:"mist", chords:"0open -5m 1M 0open -4M -5open 1M 0open",
      description:"霧の山道に独奏尺八と同じ鈴の反響。低い木管だけが足取りに寄り添う。",
      tune:[
        ". 1 - - 0 - . 5", "7 - 5 1 - - . .", "8 7 - . 5 1 - -", "0 - . . 7 - - .",
        "8 - . . 12 8 - 7", "5 - 7 - . 1 5 -", "13 - 12 8 - 5 1 -", "7 1 0 - - . . ."]
    },
    {
      id:"officers-oath", name:"磨いた柄の記憶", scene:"officers", tempo:85, root:59,
      lead:"flute", reply:"strings", groove:"oath", chords:"0m 3M -4M -2sus -5m -4M -2M 0m",
      description:"低い笛が語る武将の来し方。弓をそろえた弦と琵琶風の撥弦が誓いを支える。",
      tune:[
        ". 0 3 5 7 - 3 -", "10 - 7 3 . 7 10 -", "8 - . 3 0 3 7 -", "5 2 - - . 5 2 -",
        "5 8 10 - 12 - 8 -", "15 - 12 8 3 - . 7", "10 7 2 - 5 7 2 -", "3 - . 2 0 - - ."]
    },
    {
      id:"council-lantern", name:"軍扇の裏", scene:"chronicle", tempo:90, root:55,
      lead:"shamisen", reply:"sho", groove:"lantern", chords:"0open 1M 0m -5open -4M 0m 1M 0open",
      description:"箏の低音が指令の間を刻み、三味線と木管が軍議の問いと返答を分け合う。",
      tune:[
        ". 0 . 7 3 . 0 1", "5 . 1 . . 8 5 1", "7 3 . . 0 . 3 7", "5 . 0 . . 5 7 .",
        "8 . 12 8 . 7 3 .", "7 . 10 . 3 . 7 10", "13 . 8 . 5 1 . 5", "7 3 . 0 - . . ."]
    },
    {
      id:"army-banner", name:"六拍の陣立て", scene:"army", tempo:109, root:57,
      lead:"brass", reply:"shamisen", groove:"banner", chords:"0open -5m -2M 0m -4M 3M -2M 0open",
      description:"三連の陣太鼓に二隊の金管が応える。小鼓の折り返しで旗持ちが歩をそろえる。",
      tune:[
        "0 - . 7 - 0 3 - 7 10 - .", "5 - 0 8 - 5 12 - . 8 5 -", "2 - 5 10 - 7 5 2 . 5 - .", "7 - . 3 - . 0 - - . 3 7",
        "8 - 12 15 - . 12 8 - 3 8 -", "10 - 15 14 - 10 7 - . 3 7 -", "14 10 7 2 - 5 7 5 2 5 - .", "7 - 3 0 - - . 0 . . . ."]
    },
    {
      id:"research-stars", name:"北辰のものさし", scene:"research", tempo:79, root:63,
      lead:"bell", reply:"flute", groove:"stars", chords:"0M -3m 2m -7M -5M 0M -7sus 0M",
      description:"夜の天文台に鉄琴が一音ずつ座標を打つ。ハープと遠い笛が星を結んでいく。",
      tune:[
        ". 7 - 4 11 - . 14", "9 - . 4 7 - 9 -", "5 - 9 14 - . 12 -", "11 - 7 - 2 - . .",
        "12 - . 5 9 12 - 17", "16 - 11 7 4 - - .", ". 14 9 - 7 - 2 -", "4 - 7 2 0 - . ."]
    },
    {
      id:"battle-storm", name:"紅蓮三段", scene:"battle", tempo:128, root:61,
      lead:"shamisen", reply:"brass", groove:"gallop", chords:"0m -2M 0m -4M -5m 3M -2sus 0m",
      description:"三段に分かれた撥音が駆け抜ける。重い陣太鼓に短い弦と金管の返しが切り込む。",
      tune:[
        "7 0 3 . 7 10 3 0", "5 2 . 10 7 5 2 5", "3 7 . 12 7 3 10 7", "8 3 0 8 . 12 8 .",
        "5 8 12 5 . 17 12 8", "7 10 15 10 14 . 10 7", "2 7 10 14 10 7 . 5", "3 7 2 . 0 - . ."]
    },
    {
      id:"battle-siege", name:"櫓門の鉄槌", scene:"battle", tempo:96, root:55,
      lead:"brass", reply:"strings", groove:"siege", chords:"0open -5m 1M 0m -4M 1M -5open 0open",
      description:"低いトロンボーンが門前で響く。太鼓は打つ手を交替し、包囲の終盤に全弦が迫る。",
      tune:[
        ". 0 - 7 . 0 3 -", "5 - - . 8 5 0 -", "1 - 5 - 8 5 1 .", "3 - 7 3 0 - . .",
        "8 - 3 8 12 - 15 -", "13 - - . 8 - 5 1", "7 5 . 0 5 7 1 -", "0 - . 7 0 - - ."]
    },
    {
      id:"victory-horizon", name:"白金の凱旋門", scene:"victory", tempo:116, root:60,
      lead:"brass", reply:"flute", groove:"fan", chords:"0M -7M -3m -5M 2m -5M -7M 0M",
      description:"三連の号角が凱旋の橋へ踏み出す。鈴、ティンパニ、応答する高弦が勝鬨を迎える。",
      tune:[
        "4 - 7 12 - 4 7 - . 12 16 -", "11 7 - 2 - . 7 11 14 11 - .", "9 - 12 16 12 9 4 - . 7 9 -", "5 - 9 12 - - 9 - . 5 7 -",
        "14 - . 9 14 17 14 - 12 9 5 -", "12 17 - 21 - 17 14 12 9 5 - .", "11 14 19 14 - 11 7 9 11 14 11 7", "12 - 7 4 2 4 0 - - . . ."]
    },
    {
      id:"defeat-moon", name:"渡せなかった書状", scene:"defeat", tempo:66, root:57,
      lead:"strings", reply:"flute", groove:"lunar", chords:"0m -5m -4M -2sus 3M -4M -5open 0open",
      description:"独奏チェロが下書きの一節を繰り返す。尺八の短い返事から、最後に開放弦だけが残る。",
      tune:[
        ". 3 - 0 - - . .", "5 - - . 0 3 5 -", "8 - 7 3 0 - . .", "2 - - - . . 5 2",
        "3 7 - 10 - - . 7", "8 - . 3 7 - 8 -", "5 - . 2 7 - 5 2", "0 - - - - . . ."]
    },
    {
      id:"winter-silence", name:"氷柱の茶室", scene:"town", tempo:72, root:60,
      lead:"bell", reply:"strings", groove:"snow", chords:"0m -2sus -4M -5m 3M -4M -2sus 0open",
      description:"一粒ずつ落ちる鈴に箏のかすかな倍音が寄り添う。雪の茶室を少人数の室内楽で描く。",
      tune:[
        ". . 3 - . 7 - -", "5 - . . 2 - . .", "8 - . 3 0 - - .", "5 - 7 - . . . .",
        "10 - . . 15 - 10 -", "12 8 - . 3 - . .", "2 - . 7 5 - 2 -", "7 - . 0 - - . ."]
    },
    {
      id:"unification", name:"天つ風、四海を渡る", scene:"menu", tempo:93, root:62,
      lead:"flute", reply:"brass", groove:"horizon", chords:"0M -7M -5M -3m 2m -5M -7sus 0M",
      description:"四海を渡る笛の旋律に、箏と弦の波が押し寄せる。遠くの角笛を大太鼓が迎える終曲。",
      tune:[
        ". 4 7 - 12 - 9 7", "2 - 7 11 14 - 7 -", "9 - 5 2 . 5 9 12", "16 - 12 9 4 - . .",
        "5 - 9 14 17 - 14 9", "12 - - 9 5 9 12 -", "7 9 14 - 11 - 7 2", "4 - 7 2 0 - - ."]
    },
  ].map(score => ({...score, bars:32, beats:4}));
  const SUPPLIED_TRACKS = Object.freeze([
    {id:'shitaku',name:'支度',scene:'title',duration:57.6,description:'ゲーム開始前のトップメニューと、本拠を選んでいる間のBGM。'},
    {id:'asakatsu',name:'朝活',scene:'morning',duration:202.52,description:'朝 05:00〜11:59。端末の時刻に合わせて流れる朝のBGM。'},
    {id:'hirukatsu',name:'昼活',scene:'day',duration:359.88,description:'昼 12:00〜17:59。端末の時刻に合わせて流れる昼のBGM。'},
    {id:'yorukatsu',name:'夜活',scene:'night',duration:170,description:'夜 18:00〜翌04:59。端末の時刻に合わせて流れる夜のBGM。'}
  ].map(track=>Object.freeze({...track,title:track.name,recordingOnly:true,
    recording:'assets/music/'+track.id+'.mp3',durationSeconds:Math.round(track.duration),sampleRate:48000})));
  const TRACKS = Object.freeze([...SUPPLIED_TRACKS,...SCORES.map(t => Object.freeze({
    id:t.id,name:t.name,title:t.name,scene:t.scene,tempo:t.tempo,bars:t.bars,
    recording:'assets/music/'+t.id+'.mp3?v=4.9.10-20261123',
    beatsPerBar:t.beats,duration:t.bars*t.beats*60/t.tempo,
    durationSeconds:Math.round(t.bars*t.beats*60/t.tempo),description:t.description
  }))]);
  const BROADCAST_TRACK = Object.freeze({id:'operation-broadcast',name:'全体BGM 00004',title:'全体BGM 00004',scene:'broadcast',recordingOnly:true,
    recording:'assets/music/operation-broadcast.mp3',duration:202.12,durationSeconds:202,sampleRate:48000,description:'全プレイヤーに向けて流す共通BGM。'});
  const CLOISTERED_TRACK = Object.freeze({id:'cloistered-emperor',name:'法皇院政',title:'法皇院政',scene:'broadcast',recordingOnly:true,
    recording:'assets/music/cloistered-emperor.mp3',duration:360,durationSeconds:360,sampleRate:48000,description:'法皇が活動している間、全プレイヤーへ流れるBGM。'});
  const BROADCAST_PLAYLIST=Object.freeze([BROADCAST_TRACK,...TRACKS]);
  const trackById = new Map([...TRACKS,BROADCAST_TRACK,CLOISTERED_TRACK].map(track=>[track.id,track]));
  const byId = new Map(SCORES.map(t=>[t.id,t]));
  const compiled = new Map();
  const clamp = (n,a,b)=>Math.max(a,Math.min(b,n));
  const frequency = midi => 440*Math.pow(2,(midi-69)/12);
  // The device's local wall clock controls music, independently of the game's
  // calendar and server time. Local setHours also follows timezone/DST changes.
  function daypartTrackId(date=new Date()){
    const hour=date.getHours();
    return hour>=5&&hour<12?'asakatsu':hour>=12&&hour<18?'hirukatsu':'yorukatsu';
  }
  function automaticTrackId(scene='game',date){return scene==='title'?'shitaku':daypartTrackId(date);}
  function nextDaypartDelay(date=new Date()){
    const next=new Date(date.getTime()),hour=date.getHours();
    if(hour<5)next.setHours(5,0,0,0);
    else if(hour<12)next.setHours(12,0,0,0);
    else if(hour<18)next.setHours(18,0,0,0);
    else{next.setDate(next.getDate()+1);next.setHours(5,0,0,0);}
    return Math.max(0,next.getTime()-date.getTime());
  }
  // These sections are composed into the score, not produced by changing volume.
  // The middle break removes the rhythmic bed; the theme returns in a wider
  // register before a distinct climax and a tonic cadence back into the loop.
  const FORM = Object.freeze([
    {id:'intro',name:'序奏',energy:.48},
    {id:'build',name:'高まり',energy:.68},
    {id:'theme',name:'主題',energy:.88},
    {id:'break',name:'静寂',energy:.40},
    {id:'rise',name:'再起',energy:.80},
    {id:'climax',name:'大合奏',energy:1.08},
    {id:'coda',name:'結び',energy:.63}
  ].map(section=>Object.freeze(section)));
  const VOICE_LIMIT=40, SOURCE_LIMIT=88;
  const SOURCE_COST=Object.freeze({pluck:1,shamisen:1,flute:4,sho:2,strings:2,brass:2,choir:2,kane:3,tsuzumi:1,bell:3,bass:2,taiko:1,odaiko:1,wood:1,cymbal:1,hat:1});
  const PART_PRIORITY=Object.freeze({lead:9,bass:8,percussion:7,answer:6,harmony:4,ostinato:3,ornament:2,effect:10});
  const ROOM_SEND=Object.freeze({pluck:.34,shamisen:.22,flute:.52,sho:.66,strings:.48,brass:.35,choir:.70,kane:.40,tsuzumi:.16,bell:.46,bass:.08,taiko:.16,odaiko:.22,wood:.14,cymbal:.27,hat:.10});
  function voiceLifetime(type,duration){
    const end=clamp(duration,.08,6);
    return ({pluck:Math.min(2.5,end+.8),shamisen:Math.min(1.95,end+.55),flute:end+.2,sho:end+.43,strings:end+.31,brass:end+.19,choir:end+.58,kane:2.85,tsuzumi:.25,bell:end+1.05,bass:end+.06,taiko:.93,odaiko:1.67,wood:.10,cymbal:2.8,hat:.09})[type]||.09;
  }
  function scorePeak(events,secondsPerBeat,duration){
    const edges=[];
    // Include the preceding loop's releases at the new introduction.
    for(const cycle of [-1,0])for(const event of events){const at=cycle*duration+event.beat*secondsPerBeat,cost=SOURCE_COST[event.type]||1;edges.push({at,voices:1,sources:cost},{at:at+voiceLifetime(event.type,event.duration*secondsPerBeat),voices:-1,sources:-cost});}
    edges.sort((a,b)=>a.at-b.at||a.voices-b.voices);
    let voices=0,sources=0,maxVoices=0,maxSources=0;
    for(const edge of edges){voices+=edge.voices;sources+=edge.sources;if(edge.at>=0&&edge.at<duration){maxVoices=Math.max(maxVoices,voices);maxSources=Math.max(maxSources,sources);}}
    return{voices:maxVoices,sources:maxSources};
  }
  // Eight-step accompaniment and sixteen-step percussion parts. Digits are
  // chord voices from low to high. Spaces in drum notation divide the beats.
  const GROOVES = {
    river:      {keys:'0..213.2', bass:'0...2...', kit:'t... .... d... ..w.', sway:.045},
    still:      {keys:'0.....21', bass:'0.......', kit:'', sway:.018},
    harvest:    {keys:'0.123.13', bass:'0..2...1', kit:'t..w ..d. t..d ..w.', sway:.095},
    market:     {keys:'1.20.103', bass:'0.2..021', kit:'.w.d T.w. .d.. t.wd', sway:.070},
    procession: {keys:'0...12.2', bass:'0.2.0..2', kit:'B... w..d t... ...d', sway:.015},
    mist:       {keys:'0....1..', bass:'0.......', kit:'.... ..d. .... ....', sway:.030},
    oath:       {keys:'0..21.32', bass:'0...21..', kit:'T... .d.. .... w...', sway:.020},
    lantern:    {keys:'0.10..2.', bass:'0..2..0.', kit:'.w.. ..d. w... .d..', sway:.014},
    banner:     {keys:'0.2.02.1', bass:'0.02.0.2', kit:'B.d. .w.d T..w .d.d', sway:.005},
    stars:      {keys:'0..2341.', bass:'0...2...', kit:'', sway:.028},
    gallop:     {keys:'021.32.1', bass:'0.20.20.', kit:'B.dd T.d. B.dT .dd.', sway:0},
    siege:      {keys:'0.0..21.', bass:'0....2..', kit:'B... T... ..dT ....', sway:0},
    fan:        {keys:'0..2.134', bass:'0.2...12', kit:'B..d ..w. T.dd ...d', sway:.010},
    lunar:      {keys:'0.....1.', bass:'0.......', kit:'', sway:.018},
    snow:       {keys:'0....3.2', bass:'0.......', kit:'', sway:.032},
    horizon:    {keys:'0.2.3142', bass:'0..2..1.', kit:'T..d .... t... ..d.', sway:.027}
  };
  const CHORDS = {M:[0,4,7,12,16], m:[0,3,7,12,15], sus:[0,5,7,12,14], open:[0,7,12,14,19]};
  const DRUMS = {B:'odaiko',T:'taiko',t:'taiko',d:'tsuzumi',w:'wood'};
  const DRUM_LEVEL = {B:.80,T:.65,t:.43,d:.34,w:.34};

  // Each definition has the fundamental, stick noise decay and the
  // inharmonic membrane modes [ratio, amplitude, decay in seconds].
  const DRUM_MODELS={
    odaiko:[52,.019,[[1,.65,.36],[1.52,.28,.32],[1.97,.23,.24],[2.63,.13,.17],[3.72,.10,.12],[5.61,.09,.070]]],
    taiko:[86,.014,[[1,.66,.21],[1.58,.30,.20],[2.16,.20,.14],[2.82,.16,.095],[4.19,.10,.064],[6.7,.055,.042]]],
    tsuzumi:[238,.010,[[1,.60,.072],[1.63,.28,.053],[2.25,.24,.049],[3.36,.16,.039],[5.41,.11,.028]]],
    wood:[640,.006,[[1,.50,.024],[1.47,.30,.019],[2.70,.19,.014],[4.11,.11,.010]]]
  };

  function readMeasure(measure) {
    const phrase=[];
    const steps=measure.split(' '),unit=4/steps.length;
    for(const [position,token] of steps.entries()){
      if(token==='-')phrase[phrase.length-1].length+=unit;
      else phrase.push({position:position*unit,length:unit,semitone:token==='.'?null:Number(token)});
    }
    return phrase.filter(note=>note.semitone!==null);
  }

  function compile(t){
    if(compiled.has(t.id))return compiled.get(t.id);
    const events=[],groove=GROOVES[t.groove],melodies=t.tune.map(readMeasure);
    const harmony=t.chords.split(' ').map(symbol=>{
      const [,offset,quality]=symbol.match(/^(-?\d+)(M|m|sus|open)$/);
      return CHORDS[quality].map(interval=>t.root+Number(offset)+interval);
    });
    const martial=['battle','army','victory'].includes(t.scene);
    const reflective=['still','mist','lunar','snow','stars'].includes(t.groove);
    // The battle and fanfare cues get to their main statement in two bars.
    // The reflective cues hold their central duet and take longer to recover.
    const boundaries=martial?[0,2,7,15,19,23,30,32]:reflective?[0,4,8,16,21,25,30,32]:[0,3,8,16,20,24,30,32];
    const sections=FORM.map((section,index)=>({...section,startBar:boundaries[index],endBar:boundaries[index+1]}));
    const kit=groove.kit.replace(/ /g,'');
    const compound=t.tune[0].split(' ').length===12;
    for(let bar=0;bar<t.bars;bar++){
      const section=sections.find(s=>bar>=s.startBar&&bar<s.endBar);
      const intro=section.id==='intro',rest=section.id==='break',rise=section.id==='rise';
      const full=section.id==='climax',close=section.id==='coda',main=section.id==='theme';
      const local=bar-section.startBar;
      let measure=main?local%8:(rest||full?(local+4)%8:local%4);
      if(close)measure=6+local;
      const chord=harmony[measure],tune=melodies[measure];
      const downbeat=bar*t.beats;
      const energy=section.energy*(martial&&intro?1.48:1);
      function place(beat,type,midi,length,level,pan,part){
        // Offset the right hand and the back half of each beat ever so slightly.
        // Absolute bar boundaries stay fixed over subsequent loops.
        const offbeat=compound?0:Math.abs(beat%1-.5)<.01?groove.sway:0;
        const onset=downbeat+beat+offbeat+(part==='ostinato'?.013:0);
        const event={beat:onset,type,duration:length,velocity:clamp(level*energy,0,.92),pan,part,
          priority:PART_PRIORITY[part],section:section.id};
        if(midi!==null)event.midi=midi;
        events.push(event);
      }
      const lead=rest?(t.reply==='brass'?'flute':t.reply):t.lead;
      const phrasing=(lead==='shamisen'||lead==='pluck')?.82:.94;
      for(const [i,note] of tune.entries()){
        if((rest&&i%2===1)||(intro&&reflective&&local===0&&i>0))continue;
        const length=rest?Math.min(note.length+.40,4-note.position):note.length*phrasing;
        const pitch=t.root+note.semitone+(rest&&lead==='strings'?-12:0)+(rise&&local>=2&&t.groove==='gallop'?12:0);
        const accent=(i===0?.84:.7)+(i%3===2?.05:0);
        place(note.position,lead,pitch,length,accent,lead==='shamisen'?-.12:.05,'lead');
        // The penultimate melody note at the height of the cue has a short
        // approach ornament. Leave room for breaths at phrase endings.
        if(full&&i===tune.length-2&&note.position>.24&&note.semitone>2&&lead==='flute')
          place(note.position-.18,lead,pitch-2,.14,.30,.05,'ornament');
      }
      if(!rest||local%2===0){
        const pattern=intro||rest||close?'0.......':groove.bass;
        for(let step=0;step<8;step++){
          if(pattern[step]==='.')continue;
          const midi=chord[Number(pattern[step])]-24;
          place(step/2,'bass',midi,reflective||rest?3.5:martial?.50:1.1,.75,0,'bass');
        }
      }
      // One answering hand in the introduction; interlocking left/right
      // plucks in the faster parts. In the break a single note is left ringing.
      const keyboard=rest?'0.......':intro?'0...2...':groove.keys;
      for(let step=0;step<8;step++){
        if(keyboard[step]==='.'||(close&&local===1&&step>3))continue;
        const instrument=martial&&step%2===0?'shamisen':'pluck';
        const position=step/2+(compound&&step%2?1/6:0);
        place(position,instrument,chord[Number(keyboard[step])]-12,reflective?1.55:.64,
          .38+((step+bar)%3)*.034,step%2===0?-.44:.34,'ostinato');
      }
      // The held thirds move with the bass instead of lingering over the
      // next harmony. Avoid scoring the same note in both registers.
      if(!rest&&(!intro||local===0)){
        place(.025,'strings',chord[1]-12,full||reflective?3.25:2.35,.33,-.29,'harmony');
        if(main||full||close)place(.065,'strings',chord[2],2.7,.25,.30,'harmony');
      }
      if((rest&&local===0)||(full&&local%2===0)){
        place(.10,'choir',chord[2],rest?3.4:2.85,.25,.26,'harmony');
        if(full)place(.13,'choir',chord[0],2.75,.21,-.19,'harmony');
      }
      // A separate answer fits the space around each cadence, taking over
      // from the lead for a beat or echoing the end with wider orchestration.
      if((main&&local%2===1)||rise||full){
        const answering=t.reply;
        const high=answering==='flute'||answering==='bell'?12:0;
        place(1.34,answering,chord[local%2?2:1]+high,.79,full?.54:.39,-.31,'answer');
        if(full||local%2===1)place(2.68,answering,chord[local%2?0:2]+high,.87,.43,.26,'answer');
      }
      if((full||rise)&&martial){
        for(const beat of [.5,1.5,2.5,3.5])
          place(beat,'strings',chord[beat<2?0:2]-12,.30,.46,-.37,'ostinato');
        if(full&&t.lead!=='brass')place(.05,'brass',chord[2],1.48,.54,.21,'answer');
      }else if(full&&!martial&&local%2===1){
        place(.16,'sho',chord[0],3.1,.27,.19,'harmony');
        place(3.12,'bell',chord[2]+12,.64,.23,.46,'ornament');
      }
      if((bar===0||full&&local===0)&&(!martial||t.scene==='victory'))
        place(0,'kane',chord[2],1.7,.24,.38,'ornament');
      if((rise||full)&&(!reflective||t.groove==='stars')&&local%2===0){
        // A cascading response in the upper strings, against the sustained
        // middle voices. It joins only at phrase boundaries.
        [0,1,2,3].forEach((voice,index)=>place(2.20+index/3,'pluck',chord[voice],.40,.31+index*.055,.44-index*.16,'ornament'));
      }
      if(kit){
        for(let step=0;step<kit.length;step++){
          const stroke=kit[step];if(stroke==='.')continue;
          if(rest||intro&&!martial){if(step!==0||local%2===1)continue;}
          if(close&&(local===1?step>0:step>8))continue;
          place(step/4,DRUMS[stroke],null,.32,DRUM_LEVEL[stroke],stroke==='w'?-.32:stroke==='d'?.30:0,'percussion');
        }
        if((main||rise||full)&&bar===section.endBar-1){
          for(let i=0;i<4;i++)place(3+i*.25,'tsuzumi',null,.25,.23+i*.08,i%2?.32:-.28,'percussion');
        }
        if(full&&local===0)place(0,'cymbal',null,1.4,.34,.26,'percussion');
      }
    }
    events.sort((a,b)=>a.beat-b.beat||b.priority-a.priority);
    const strokeCounts=new Map();
    for(const event of events){
      if(!DRUM_MODELS[event.type])continue;
      const count=strokeCounts.get(event.type)||0;
      event.alternate=count%2;
      strokeCounts.set(event.type,count+1);
    }
    const secondsPerBeat=60/t.tempo,duration=t.bars*t.beats*secondsPerBeat;
    const result={events,secondsPerBeat,duration,sections,peak:scorePeak(events,secondsPerBeat,duration)};
    compiled.set(t.id,result);
    return result;
  }
  class SengokuMusic {
    constructor({volume=10,scene='game',onTrackChange=null,onPlaybackError=null,onPlaybackBlocked=null,onStateChange=null}={}) {
      this._volume=clamp(Number(volume)||0,0,100);this._scene=scene==='title'?'title':'game';
      this._onTrackChange=onTrackChange;this._onPlaybackError=onPlaybackError;this._onPlaybackBlocked=onPlaybackBlocked;this._onStateChange=onStateChange;
      this._context=null;this._master=null;this._compressor=null;this._reverb=null;
      this._currentId=null;this._session=null;this._playing=false;this._auto=true;
      this._timer=null;this._pauseTimer=null;this._token=0;this._resumePosition=0;this._disposed=false;
      this._daypartTimer=null;this._daypartSync=null;
      this._manualId=null;this._broadcast=null;this._broadcastRevision=-1;this._broadcastClock=null;
      this._cloistered=null;this._cloisteredClock=null;
      this._noise=null;this._drumCache=new Map();this._pluckCache=new Map();this._waveCache=new Map();this._sessions=new Set();
      this._streamPreparations=new Set();
      this._voices=new Set();this._sourceCount=0;this._droppedVoices=0;
      this._audioElement=null;this._streamDestination=null;this._audioSession=null;
      this._previousSessionType=null;this._ownsAudioSession=false;this._outputToken=0;this._pageActive=true;this._voiceActive=false;
      this._normalizingRate=false;this._rateChangeHandler=()=>this._normalPlaybackRate();
      this._visibilityHandler=()=>this._onVisibility();
      this._pageHideHandler=()=>{this._pageActive=false;this._cancelPendingResume();this._clearScheduler();this._clearDaypartTimer();this._suspendOutput();};
      this._pageShowHandler=()=>{this._pageActive=true;return this._onVisibility();};
      this._contextStateHandler=()=>{
        if(this._context?.state==='running'&&this._playing&&!this._hidden()){this._schedule();this._armDaypartTimer();}
        else{this._clearScheduler();this._clearDaypartTimer();}
        this._notifyState();
      };
      this._audioSessionHandler=()=>{
        // Let the browser finish calls/other exclusive audio before resuming.
        // Repeated resume() calls here would steal audio focus back from it.
        if(this._audioSession?.state==='interrupted'){
          this._cancelPendingResume();
          this._clearScheduler();this._clearDaypartTimer();
          if(this._session?.recording)this._smoothGain(this._session.recording.gain.gain,0,.035);
        }else if(this._audioSession?.state==='active'){
          return this._onVisibility();
        }
      };
      if(typeof document!=='undefined')document.addEventListener('visibilitychange',this._visibilityHandler);
      global.addEventListener?.('pagehide',this._pageHideHandler);
      global.addEventListener?.('pageshow',this._pageShowHandler);
    }
    get currentId(){return this._currentId;}
    get currentTrack(){return trackById.get(this._currentId)||null;}
    get broadcast(){const active=this._cloisteredPlan();return active?{enabled:true,mode:'loop',source:CLOISTERED_TRACK.id,revision:active.revision,startedAt:this._cloistered.startedAt,expiresAt:this._cloistered.expiresAt}:this._broadcast?{...this._broadcast}:null;}
    _normalTrackId(){return this._auto?automaticTrackId(this._scene):this._manualId||(![BROADCAST_TRACK.id,CLOISTERED_TRACK.id].includes(this._currentId)&&this._currentId)||SCORES[0].id;}
    _cloisteredPlan(){
      const state=this._cloistered,clock=this._cloisteredClock;if(!state?.active||!clock)return null;
      const now=clock.serverMs+Math.max(0,Date.now()-clock.receivedAt),remaining=(Date.parse(state.expiresAt)-now)/1000;
      if(remaining<=0)return null;
      const position=Math.max(0,(now-Date.parse(state.startedAt))/1000)%CLOISTERED_TRACK.duration;
      return{id:CLOISTERED_TRACK.id,position,remaining:Math.min(remaining,CLOISTERED_TRACK.duration-position),revision:'cloistered:'+state.holder.id+':'+state.startedAt,mode:'loop'};
    }
    _broadcastPlan(){
      const cloistered=this._cloisteredPlan();if(cloistered)return cloistered;
      const state=this._broadcast,clock=this._broadcastClock;if(!state?.enabled||!clock)return null;
      const elapsed=Math.max(0,(clock.serverMs+Date.now()-clock.receivedAt-Date.parse(state.startedAt))/1000),tracks=state.mode==='continuous'?BROADCAST_PLAYLIST:[BROADCAST_TRACK];
      const total=tracks.reduce((sum,track)=>sum+track.duration,0);let position=elapsed%total;
      for(let i=0;i<tracks.length;i++){const track=tracks[i];if(position<track.duration||i===tracks.length-1)return{id:track.id,position,remaining:Math.max(.001,track.duration-position),revision:state.revision,mode:state.mode};position-=track.duration;}
      return null;
    }
    async _programmeChanged(previous){
      const next=this._broadcastPlan(),changed=(previous?.revision??null)!==(next?.revision??null)||(previous?.id??null)!==(next?.id??null)||this._currentId===CLOISTERED_TRACK.id&&next?.id!==CLOISTERED_TRACK.id;
      this._clearDaypartTimer();
      if(this._playing&&changed){
        // Supersede an in-flight transition only when the audible programme
        // changes. Presence heartbeats and masked operator updates never seek
        // or restart the recording that is already playing.
        ++this._token;this._daypartSync=null;
        const change=this._syncDaypartTrack(true);if(change)await change.catch(error=>this._playbackFailed(error));
      }else this._armDaypartTimer();
      this._notifyState();return true;
    }
    async setCloisteredMusic(value,serverNow){
      if(this._disposed||!value||typeof value.active!=='boolean'||value.trackId!==CLOISTERED_TRACK.id||value.title!==CLOISTERED_TRACK.title)return false;
      const serverMs=Date.parse(serverNow),previousMs=this._cloisteredClock?.serverMs;
      if(!Number.isFinite(serverMs)||previousMs!==undefined&&serverMs<previousMs)return false;
      let next;
      if(value.active){
        const holder=value.holder,startedMs=Date.parse(value.startedAt),expiresMs=Date.parse(value.expiresAt);
        if(!holder||typeof holder.id!=='string'||!holder.id||holder.id.length>180||typeof holder.name!=='string'||!holder.name||holder.name.length>160||typeof value.startedAt!=='string'||typeof value.expiresAt!=='string'||!Number.isFinite(startedMs)||!Number.isFinite(expiresMs)||startedMs>serverMs||expiresMs<=startedMs)return false;
        next={active:true,trackId:CLOISTERED_TRACK.id,title:CLOISTERED_TRACK.title,holder:{id:holder.id,name:holder.name},startedAt:new Date(startedMs).toISOString(),expiresAt:new Date(expiresMs).toISOString()};
      }else{
        if(value.holder!==null||value.startedAt!==null||value.expiresAt!==null)return false;
        next={active:false,trackId:CLOISTERED_TRACK.id,title:CLOISTERED_TRACK.title,holder:null,startedAt:null,expiresAt:null};
      }
      // Replayed equal-timestamp responses must not renew a presence lease.
      if(serverMs===previousMs)return false;
      const previous=this._broadcastPlan();
      this._cloistered=next;this._cloisteredClock={serverMs,receivedAt:Date.now()};
      return this._programmeChanged(previous);
    }
    async setBroadcast(value,serverNow){
      if(this._disposed||!value||typeof value.enabled!=='boolean'||!['loop','continuous'].includes(value.mode)||!Number.isSafeInteger(value.revision)||value.revision<0||value.revision<=this._broadcastRevision)return false;
      const serverMs=Date.parse(serverNow),startedMs=Date.parse(value.startedAt);
      if(!Number.isFinite(serverMs)||value.enabled&&!Number.isFinite(startedMs))return false;
      const previous=this._broadcastPlan();
      this._broadcast={enabled:value.enabled,mode:value.mode,revision:value.revision,startedAt:value.enabled?new Date(startedMs).toISOString():null,updatedAt:typeof value.updatedAt==='string'?value.updatedAt:null};
      this._broadcastRevision=value.revision;this._broadcastClock={serverMs,receivedAt:Date.now()};
      return this._programmeChanged(previous);
    }
    get playing(){return this._playing;}
    get auto(){return this._auto;}
    get volume(){return this._volume;}
    get scene(){return this._scene;}
    get resuming(){return Boolean(this._daypartSync);}
    get audible(){const recording=this._session?.recording;return Boolean(this._playing&&this._volume>0&&!this._hidden()&&this._context?.state==='running'&&this._audioSession?.state!=='interrupted'&&this._session&&(!trackById.get(this._currentId)?.recordingOnly||recording&&(!recording.streaming||!recording.waiting&&!recording.element.paused&&recording.element.readyState>=2)));}
    _notifyState(){if(typeof this._onStateChange==='function')this._onStateChange();}
    _cancelPendingResume(){if(this._daypartSync){++this._token;this._daypartSync=null;this._notifyState();}}
    setScene(value){
      const scene=value==='title'?'title':'game';if(scene===this._scene)return;
      this._scene=scene;this._clearDaypartTimer();
      if(this._daypartSync){++this._token;this._daypartSync=null;}
      this._armDaypartTimer();
    }
    setAuto(value){
      const automatic=Boolean(value);if(automatic===this._auto)return;
      this._auto=automatic;this._clearDaypartTimer();
      if(!automatic&&this._daypartSync){++this._token;this._daypartSync=null;}
      this._armDaypartTimer();
    }
    setVoiceActive(value){
      const active=value===true;if(active===this._voiceActive)return Promise.resolve();
      this._voiceActive=active;
      // Release the music playback category before microphone capture. Keep the
      // user's playback intent and volume, so ending a call resumes the score.
      if(active){this._cancelPendingResume();this._clearScheduler();this._clearDaypartTimer();clearTimeout(this._pauseTimer);this._pauseTimer=null;return this._suspendOutput();}
      return this._onVisibility();
    }
    setVolume(value){
      this._volume=clamp(Number(value)||0,0,100);
      if(this._context&&this._master)this._smoothGain(this._master.gain,this._playing?this._volume/100*.65:0,.08);
      if(!this._playing||!this._context)return;
      if(!this._volume){this._cancelPendingResume();this._clearScheduler();this._clearDaypartTimer();this._suspendOutput();}
      else if(!this._hidden())this._onVisibility();
    }
    _hidden(){return this._voiceActive||!this._pageActive||(typeof document!=='undefined'&&document.hidden);}
    _clearDaypartTimer(){clearTimeout(this._daypartTimer);this._daypartTimer=null;}
    _canAutoSync(){return (this._auto||this._broadcast?.enabled||this._cloisteredPlan()||this._currentId===CLOISTERED_TRACK.id)&&this._playing&&this._volume>0&&!this._hidden()&&!this._disposed&&this._audioSession?.state!=='interrupted';}
    _armDaypartTimer(){
      this._clearDaypartTimer();
      const broadcast=this._broadcastPlan();
      if(!this._canAutoSync()||!broadcast&&this._scene==='title'&&this._currentId!==CLOISTERED_TRACK.id)return;
      // Check at the boundary, with at most one quiet wall-clock check per
      // minute so a changed device clock/timezone does not leave a stale track.
      const delay=broadcast?Math.min(60000,broadcast.remaining*1000+25):Math.min(60000,nextDaypartDelay()+25);
      this._daypartTimer=setTimeout(()=>{
        this._daypartTimer=null;
        if(!this._canAutoSync())return;
        const change=this._syncDaypartTrack();
        if(change)change.catch(error=>this._playbackFailed(error));
        else this._armDaypartTimer();
      },delay);
    }
    _syncDaypartTrack(forceResume=false){
      if(!this._playing||!this._volume||this._hidden()||this._disposed||this._audioSession?.state==='interrupted'||!this._auto&&!this._broadcastPlan()&&this._currentId!==CLOISTERED_TRACK.id&&!forceResume)return null;
      const id=this._broadcastPlan()?.id||this._normalTrackId();if(id===this._currentId&&!forceResume)return null;
      if(this._daypartSync?.id===id)return this._daypartSync.promise;
      const pending={id,promise:null};this._daypartSync=pending;
      this._notifyState();
      pending.promise=this.attemptPlayback(this._normalTrackId()).then(outcome=>{
        if(outcome==='waiting')this._playbackFailed(Object.assign(new Error('音声の再生は操作を待っています。'),{name:'NotAllowedError'}));
        else if(outcome==='playing'&&!this._hidden()&&this._volume&&this._audioSession?.state!=='interrupted'){
          if(this._session?.recording)this._smoothGain(this._session.recording.gain.gain,1,.10);
          this._notifyState();
        }
      }).finally(()=>{if(this._daypartSync===pending){this._daypartSync=null;this._notifyState();}});
      return pending.promise;
    }
    _playbackFailed(error){
      if(this._disposed)return;
      this.pause();
      if(error?.name==='NotAllowedError'){
        if(typeof this._onPlaybackBlocked==='function')this._onPlaybackBlocked(error);
      }else if(typeof this._onPlaybackError==='function')this._onPlaybackError(error);
    }
    _smoothGain(param,value,time){
      const now=this._context.currentTime;
      if(typeof param.cancelAndHoldAtTime==='function')param.cancelAndHoldAtTime(now);
      else {param.cancelScheduledValues(now);param.setValueAtTime(param.value,now);}
      param.linearRampToValueAtTime(value,now+time);
    }
    _preparePlaybackSession(){
      // A Web Audio context defaults to ambient on iOS. Music is playback:
      // this category permits sound with the Ring/Silent switch on supported
      // browsers, while still respecting system volume and autoplay policy.
      try {
        const session=global.navigator?.audioSession;
        if(!session||typeof session.type!=='string')return false;
        if(this._audioSession!==session){
          this._audioSession?.removeEventListener?.('statechange',this._audioSessionHandler);
          this._audioSession=session;
          session.addEventListener?.('statechange',this._audioSessionHandler);
        }
        if(this._volume>0&&!this._hidden()&&!this._ownsAudioSession&&session.state!=='interrupted'){
          const previous=session.type;
          session.type='playback';
          if(session.type!=='playback')return false;
          this._previousSessionType=previous;this._ownsAudioSession=true;
        }
        return true;
      } catch(_){return false;}
    }
    _releasePlaybackSession(){
      if(!this._ownsAudioSession)return;
      this._ownsAudioSession=false;
      try {if(this._audioSession?.type==='playback')this._audioSession.type=this._previousSessionType||'auto';}catch(_){}
      this._previousSessionType=null;
    }
    _normalPlaybackRate(){
      if(this._normalizingRate)return;this._normalizingRate=true;
      try{
        // A remembered media rate or external rate-change event must not
        // speed up the score's sole MediaStream playback sink.
        const element=this._audioElement;
        if(element){if(element.defaultPlaybackRate!==1)element.defaultPlaybackRate=1;if(element.playbackRate!==1)element.playbackRate=1;if('preservesPitch' in element)element.preservesPitch=true;}
        const now=this._context?.currentTime||0;
        for(const session of this._sessions){const source=session.recording?.source;if(!source)continue;
          if(source.playbackRate&&source.playbackRate.value!==1){source.playbackRate.cancelScheduledValues?.(now);source.playbackRate.setValueAtTime(1,now);}
          if(source.detune&&source.detune.value!==0){source.detune.cancelScheduledValues?.(now);source.detune.setValueAtTime(0,now);}
        }
        for(const record of [...this._streamPreparations,...Array.from(this._sessions,s=>s.recording).filter(r=>r?.streaming)]){
          const audio=record.element;if(audio.defaultPlaybackRate!==1)audio.defaultPlaybackRate=1;if(audio.playbackRate!==1)audio.playbackRate=1;if('preservesPitch' in audio)audio.preservesPitch=true;
        }
      }catch(_){/* Unsupported platform properties retain their native 1x default. */}
      finally{this._normalizingRate=false;}
    }
    _createCloisteredStream(id){
      if(id!==CLOISTERED_TRACK.id||typeof this._context?.createMediaElementSource!=='function'||!global.document?.createElement)return null;
      let element,source,gain,record;
      try{
        element=global.document.createElement('audio');element.preload='none';element.autoplay=false;element.controls=false;element.loop=true;element.defaultPlaybackRate=1;element.playbackRate=1;
        element.setAttribute('playsinline','');element.setAttribute('webkit-playsinline','');if('preservesPitch' in element)element.preservesPitch=true;
        source=this._context.createMediaElementSource(element);gain=this._context.createGain();gain.gain.value=0;source.connect(gain);gain.connect(this._master);
        record={streaming:true,element,source,gain,session:null,disposed:false,error:null,retireTimer:null,playPending:false,playEpoch:0,waiting:false};
        record.metadata=()=>{if(record.disposed)return;this._syncStreamingPosition(record,this._broadcastPlan(),true);this._notifyState();};
        record.stateChange=()=>{if(!record.disposed)this._notifyState();};
        record.waitingChange=()=>{if(!record.disposed){record.waiting=true;this._notifyState();}};
        record.playing=()=>{
          if(record.disposed)return;if(record.session&&!record.session.active){element.pause();return;}
          record.waiting=false;const plan=this._broadcastPlan();
          if(record.session&&plan?.id!==CLOISTERED_TRACK.id){const change=this._syncDaypartTrack(true);change?.catch(error=>this._playbackFailed(error));}
          else this._syncStreamingPosition(record,plan);
          this._notifyState();
        };
        record.failure=()=>{if(record.disposed)return;record.error=new Error('音源を読み込めませんでした。通信を確認して、再生ボタンでお試しください。');if(record.session?.active&&this._session===record.session)this._playbackFailed(record.error);};
        element.addEventListener('loadedmetadata',record.metadata);element.addEventListener('error',record.failure);element.addEventListener('ratechange',this._rateChangeHandler);
        element.addEventListener('playing',record.playing);for(const event of ['waiting','stalled'])element.addEventListener(event,record.waitingChange);for(const event of ['canplay','pause'])element.addEventListener(event,record.stateChange);
        element.src=CLOISTERED_TRACK.recording;this._streamPreparations.add(record);return record;
      }catch(_){
        try{element?.pause();element?.removeAttribute?.('src');element?.load?.();source?.disconnect();gain?.disconnect();}catch(_){}
        return null;
      }
    }
    _syncStreamingPosition(record,plan,force=false){
      if(record?.disposed||!record?.streaming||plan?.id!==CLOISTERED_TRACK.id||record.element.readyState<1)return;
      const duration=Number.isFinite(record.element.duration)&&record.element.duration>0?record.element.duration:CLOISTERED_TRACK.duration,position=plan.position%duration;
      if(force||Math.abs(record.element.currentTime-position)>.35){try{record.element.currentTime=position;}catch(_){return;}}
      if(record.session){record.session.position=position;record.session.start=this._context.currentTime-position;record.session.score.duration=duration;}
    }
    _startStreamingPlayback(record){
      if(!record||record.disposed||this._hidden()||!this._volume)return;
      this._syncStreamingPosition(record,this._broadcastPlan());
      if(record.playPending&&!record.element.paused)return;
      const epoch=++record.playEpoch;record.playPending=true;record.error=null;
      // Call in the same user gesture as the output sink/context. Native media
      // buffers compressed data incrementally; it never creates a six-minute
      // stereo PCM AudioBuffer. Loading may outlast the autoplay deadline.
      try{Promise.resolve(record.element.play()).then(()=>{if(epoch!==record.playEpoch||record.disposed)return;record.playPending=false;record.playing();},error=>{
        if(epoch!==record.playEpoch||record.disposed)return;record.playPending=false;if(this._hidden()||!this._volume)return;
        record.error=error;if(record.session?.active&&this._session===record.session)this._playbackFailed(error);
      });}catch(error){record.playPending=false;record.error=error;}
    }
    _releaseStreaming(record){
      if(!record||record.disposed)return;record.disposed=true;clearTimeout(record.retireTimer);this._streamPreparations.delete(record);
      const element=record.element;element.removeEventListener('loadedmetadata',record.metadata);element.removeEventListener('error',record.failure);element.removeEventListener('ratechange',this._rateChangeHandler);
      element.removeEventListener('playing',record.playing);for(const event of ['waiting','stalled'])element.removeEventListener(event,record.waitingChange);for(const event of ['canplay','pause'])element.removeEventListener(event,record.stateChange);
      try{element.pause();element.removeAttribute('src');element.load();}catch(_){}
      try{record.source.disconnect();record.gain.disconnect();}catch(_){}record.session=null;
    }
    _connectOutput(ctx){
      if(this._preparePlaybackSession()){this._master.connect(ctx.destination);return;}
      // Older browsers can use a media playback sink for the actual score.
      // There is no silent unlock file, microphone capture or duplicate output.
      if(typeof ctx.createMediaStreamDestination==='function'&&global.document?.createElement){
        let sink,element;
        try {
          element=global.document.createElement('audio');
          if(!('srcObject' in element))throw new Error('MediaStream playback unavailable');
          sink=ctx.createMediaStreamDestination();element.srcObject=sink.stream;
          element.autoplay=false;element.controls=false;element.preload='none';
          element.setAttribute('playsinline','');element.setAttribute('webkit-playsinline','');
          this._master.connect(sink);this._streamDestination=sink;this._audioElement=element;
          element.addEventListener?.('ratechange',this._rateChangeHandler);this._normalPlaybackRate();
          return;
        } catch(_){
          try {element?.pause();if(element)element.srcObject=null;sink?.disconnect();}catch(_){}
          for(const track of sink?.stream?.getTracks?.()||[])track.stop();
        }
      }
      this._master.connect(ctx.destination);
    }
    async _resumeOutput(stream=null){
      const token=++this._outputToken;
      if(this._disposed||!this._context||this._hidden()||!this._volume)return false;
      this._preparePlaybackSession();
      this._normalPlaybackRate();
      if(this._audioSession?.state==='interrupted')return false;
      // Invoke both before the first await, in the initiating tap/click.
      // A media play() delayed until after resume() can lose user activation.
      try {
        const resume=this._context.resume();
        let play;try {play=this._audioElement?.play();}catch(error){play=Promise.reject(error);}
        this._startStreamingPlayback(stream);
        await Promise.all([resume,play]);
        if(token!==this._outputToken||this._disposed||this._hidden()||!this._volume)return false;
        if(stream?.error)throw stream.error;
        return true;
      } catch(error){
        if(token!==this._outputToken||this._disposed)return false;
        this._clearScheduler();this._suspendOutput();throw error;
      }
    }
    _suspendOutput(){
      ++this._outputToken;
      try {this._audioElement?.pause();}catch(_){}
      for(const record of [...this._streamPreparations,...Array.from(this._sessions,s=>s.recording).filter(r=>r?.streaming)])try{record.playEpoch++;record.playPending=false;record.element.pause();}catch(_){}
      this._releasePlaybackSession();
      return this._context?.suspend().catch(()=>{});
    }
    _ensureContext(){
      if(this._context)return;
      const AC=global.AudioContext||global.webkitAudioContext;
      if(!AC)throw new Error('このブラウザではWeb Audioを利用できません。');
      const ctx=this._context=new AC({latencyHint:'playback'});
      ctx.addEventListener?.('statechange',this._contextStateHandler);
      this._master=ctx.createGain();this._master.gain.value=0;
      this._compressor=ctx.createDynamicsCompressor();
      this._compressor.threshold.value=-20;this._compressor.knee.value=16;
      this._compressor.ratio.value=3.5;this._compressor.attack.value=.012;this._compressor.release.value=.30;
      this._compressor.connect(this._master);this._connectOutput(ctx);
      this._reverb=ctx.createConvolver();
      const impulse=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*1.85),ctx.sampleRate);
      let seed=6289;
      for(let channel=0;channel<2;channel++) {
        const data=impulse.getChannelData(channel);
        for(let i=0;i<data.length;i++){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          const seconds=i/ctx.sampleRate,build=clamp((seconds-.018)/.055,0,1);
          data[i]=((seed/4294967296)*2-1)*build*Math.exp(-seconds*3.8)*.23;
        }
        // Discrete early reflections place the ensemble in a room before the
        // diffused tail. The channels differ without an ever-running delay loop.
        for(const [seconds,level] of [[.027,.21],[.051,.14],[.083,.09],[.117,.055]]){
          const at=Math.round((seconds+channel*.007)*ctx.sampleRate);if(at<data.length)data[at]+=level;
        }
      }
      this._reverb.buffer=impulse;
      this._reverbHighpass=ctx.createBiquadFilter();this._reverbHighpass.type='highpass';this._reverbHighpass.frequency.value=165;
      this._reverbLowpass=ctx.createBiquadFilter();this._reverbLowpass.type='lowpass';this._reverbLowpass.frequency.value=Math.min(5200,ctx.sampleRate*.45);
      const wet=ctx.createGain();wet.gain.value=.25;
      this._reverb.connect(this._reverbHighpass);this._reverbHighpass.connect(this._reverbLowpass);this._reverbLowpass.connect(wet);wet.connect(this._compressor);this._wet=wet;
      this._noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate),ctx.sampleRate);
      const data=this._noise.getChannelData(0);seed=9127;
      for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=((seed/4294967296)*2-1);}
    }
    async attemptPlayback(id=this._normalTrackId()){
      // Some autoplay policies keep resume() pending instead of rejecting it.
      // A single bounded attempt exposes that state without claiming playback
      // or allowing a late promise to override a later stop/track selection.
      let timer;
      // Even a same-track resume needs its own epoch: an earlier pending
      // attempt's deadline must never pause a newer successful gesture retry.
      ++this._token;
      const target=this._broadcastPlan()?.id||id,attempt=this.play(id),token=this._token;
      try{
        const outcome=await Promise.race([
          attempt.then(()=> 'settled'),
          new Promise(resolve=>{timer=setTimeout(()=>resolve('pending'),1000);})
        ]);
        if(outcome==='pending'){
          if(token!==this._token||this._disposed||!this._volume||this._hidden()||this._audioSession?.state==='interrupted')return 'cancelled';
          this.pause();await this._suspendOutput();return 'waiting';
        }
        return this._playing&&(this._currentId===target||this._currentId===this._broadcastPlan()?.id)?'playing':'cancelled';
      }catch(error){if(error?.name==='NotAllowedError')return 'waiting';throw error;}
      finally{clearTimeout(timer);}
    }
    async play(id=this._normalTrackId()){
      if(this._disposed)throw new Error('Music player has been disposed.');
      if(!trackById.has(id))throw new RangeError(`Unknown music track: ${id}`);
      if(!this._auto&&id!==BROADCAST_TRACK.id&&id!==CLOISTERED_TRACK.id)this._manualId=id;
      const plan=this._broadcastPlan();return this._playTrack(plan?.id||id,plan);
    }
    async _playTrack(id,broadcast=null){
      const current=this._session,elapsed=current&&this._context?Math.max(0,(this._context.currentTime-current.start)%current.score.duration):0;
      const needsSeek=broadcast&&(current?.broadcastRevision!==broadcast.revision||Math.abs(elapsed-broadcast.position)>.35)||!broadcast&&current?.broadcastRevision!==undefined;
      if(this._playing&&this._currentId===id&&current?.recording?.streaming){
        const token=this._token,record=current.recording;
        this._syncStreamingPosition(record,broadcast,needsSeek);
        try{
          if(await this._resumeOutput(record)){
            if(token!==this._token||this._disposed)return;
            const latest=this._broadcastPlan();if((latest?.revision??null)!==(broadcast?.revision??null)||latest?.id!==id)return this.play(this._normalTrackId());
            current.broadcastRevision=latest.revision;this._syncStreamingPosition(record,latest);this._schedule();this._armDaypartTimer();this._notifyState();
          }
        }catch(error){if(token!==this._token||this._disposed)return;this.pause();throw error;}
        return;
      }
      if(this._playing&&this._currentId===id&&!needsSeek){
        const token=this._token;
        try {if(await this._resumeOutput()){this._schedule();this._armDaypartTimer();}}
        catch(error){if(token!==this._token||this._disposed)return;this.pause();throw error;}
        return;
      }
      const token=++this._token;
      this._clearDaypartTimer();
      clearTimeout(this._pauseTimer);this._pauseTimer=null;
      this._ensureContext();
      const stream=this._createCloisteredStream(id);
      try {if(!this._hidden()&&this._volume)await this._resumeOutput(stream);}
      catch(error){this._releaseStreaming(stream);if(token!==this._token||this._disposed)return;this.pause();throw error;}
      if(token!==this._token||this._disposed){this._releaseStreaming(stream);return;}
      this._clearScheduler();
      // The shared programme may have changed while autoplay was awaiting a
      // gesture. Resolve it again before committing the newly resumed source.
      const latest=this._broadcastPlan();
      if((latest?.revision??null)!==(broadcast?.revision??null)||latest&&latest.id!==id){this._releaseStreaming(stream);return this.play(this._normalTrackId());}
      broadcast=latest;
      const same=id===this._currentId,position=broadcast?broadcast.position:same?this._resumePosition:0;
      const previous=this._session;this._retire(previous,.25);
      // Keep at most the immediately preceding song's crossfade. Repeated
      // scene changes must not stack three or more independently timed beats.
      // On a same-song resume, even one old tail would be an audible echo.
      this._finishRetiredSessions(same?null:previous);
      this._currentId=id;this._playing=true;this._resumePosition=0;
      const track=trackById.get(id),score=track.recordingOnly
        ?{events:[],secondsPerBeat:1,duration:track.duration,sections:[]}
        :compile(byId.get(id)),ctx=this._context;
      const bus=ctx.createGain(),roomBus=ctx.createGain();bus.gain.value=0;roomBus.gain.value=0;bus.connect(this._compressor);roomBus.connect(this._reverb);
      const session={id,bus,roomBus,score,voices:new Set(),recording:null,recordingTried:false,active:true,start:ctx.currentTime+.055-position,position,eventIndex:0,cycle:0};
      while(session.eventIndex<score.events.length&&score.events[session.eventIndex].beat*score.secondsPerBeat<position)session.eventIndex++;
      if(broadcast)session.broadcastRevision=broadcast.revision;
      if(stream){session.recording=stream;session.recordingTried=true;stream.session=session;this._streamPreparations.delete(stream);this._syncStreamingPosition(stream,broadcast,true);this._smoothGain(stream.gain.gain,1,.18);}
      this._session=session;this._sessions.add(session);
      bus.gain.linearRampToValueAtTime(1,ctx.currentTime+.25);
      roomBus.gain.linearRampToValueAtTime(1,ctx.currentTime+.25);
      this._smoothGain(this._master.gain,this._volume/100*.65,.1);
      if(!this._hidden()&&this._volume)this._schedule();
      else await this._suspendOutput();
      this._armDaypartTimer();
      if(typeof this._onTrackChange==='function')this._onTrackChange(trackById.get(id));
      this._notifyState();
    }
    pause(){
      ++this._token;this._playing=false;this._daypartSync=null;this._clearScheduler();this._clearDaypartTimer();
      for(const record of [...this._streamPreparations])this._releaseStreaming(record);
      this._notifyState();
      clearTimeout(this._pauseTimer);this._pauseTimer=null;
      const ctx=this._context;if(!ctx)return;
      if(this._session)this._resumePosition=trackById.get(this._session.id).recordingOnly&&!this._session.recording
        ?this._session.position:Math.max(0,(ctx.currentTime-this._session.start)%this._session.score.duration);
      this._retire(this._session,.25);this._finishRetiredSessions(this._session);this._session=null;
      this._smoothGain(this._master.gain,0,.25);
      if(this._hidden()){this._suspendOutput();return;}
      // Pause the playback sink now, and release the category after the short
      // Web Audio fade. This also cancels a pending media play() promptly.
      ++this._outputToken;try {this._audioElement?.pause();}catch(_){}
      this._pauseTimer=setTimeout(()=>{this._pauseTimer=null;if(!this._playing&&!this._disposed)this._suspendOutput();},280);
    }
    _clearScheduler(){clearTimeout(this._timer);this._timer=null;}
    async _onVisibility(){
      if(!this._context||this._disposed)return;
      if(this._hidden()||!this._volume) {
        this._cancelPendingResume();
        this._clearScheduler();this._clearDaypartTimer();clearTimeout(this._pauseTimer);this._pauseTimer=null;
        await this._suspendOutput();
      } else if(this._playing) {
        try {
          // A first foregrounding can be the browser's first real autoplay
          // attempt. Apply the same finite wait and gesture handoff as startup.
          const change=this._syncDaypartTrack(true);if(change)await change;
        }catch(error){this._playbackFailed(error);}
      }
    }
    async _loadRecording(session){
      const ctx=this._context,track=trackById.get(session.id);
      if(!track)return;
      const abort=typeof AbortController==='function'?new AbortController():null;
      session.recordingRequest=abort;
      try{
        if(!global.fetch||!ctx.decodeAudioData)throw new Error('音源を再生できません。対応するブラウザでお試しください。');
        const response=await global.fetch(track.recording,{credentials:'same-origin',signal:abort?.signal});
        if(!session.active)return;
        if(!response.ok)throw new Error('音源を読み込めませんでした。通信を確認して、再生ボタンでお試しください。');
        const bytes=await response.arrayBuffer();
        if(!session.active||this._disposed)return;
        const buffer=await ctx.decodeAudioData(bytes);
        if(!session.active||this._disposed||this._session!==session)return;
        // The MP3 contains encoder delay/padding metadata. Browser decoding
        // removes these samples so loop points describe the written bars.
        const seconds=track.recordingOnly?buffer.duration:Math.min(buffer.duration,track.duration);
        if(!Number.isFinite(seconds)||seconds<1)throw new Error('音源の読み込みを完了できませんでした。再生ボタンでお試しください。');
        const now=ctx.currentTime,broadcast=this._broadcastPlan();
        if((broadcast?.revision??null)!==(session.broadcastRevision??null)||broadcast&&broadcast.id!==session.id){
          const change=this._syncDaypartTrack(true);if(change)await change;return;
        }
        const source=ctx.createBufferSource(),gain=ctx.createGain();
        source.buffer=buffer;source.loop=!broadcast||broadcast.mode==='loop';source.loopStart=0;source.loopEnd=seconds;
        source.playbackRate?.setValueAtTime(1,now);source.detune?.setValueAtTime(0,now);
        // Supplied recordings have no substitute synthesized score. Preserve
        // their complete decoded audio and start at the saved position only
        // once loading is complete, without skipping the opening while loading.
        if(track.recordingOnly){session.score.duration=seconds;session.start=now+.025-session.position;}
        if(broadcast){session.position=broadcast.position%seconds;session.start=now+.025-session.position;}
        const start=Math.max(now+.025,session.start),offset=Math.max(0,start-session.start)%seconds;
        gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(this._audioSession?.state==='interrupted'?0:1,start+.18);
        source.connect(gain);gain.connect(this._master);
        source.onended=()=>{
          source.disconnect();gain.disconnect();source.buffer=null;
          if(session.recording?.source===source)session.recording=null;
          if(!session.active&&!session.voices.size)this._releaseSession(session);
        };
        source.start(start,offset);
        session.recording={source,gain};
        this._smoothGain(session.bus.gain,0,.18);
        this._smoothGain(session.roomBus.gain,0,.18);
        this._clearScheduler();
        this._notifyState();
      }catch(error){
        if(track.recordingOnly&&session.active&&this._session===session&&!this._disposed)this._playbackFailed(error);
        // Offline with no cached master, an interrupted request, or an old
        // decoder retain the local performance only for the sixteen scores.
      }finally{if(session.recordingRequest===abort)session.recordingRequest=null;}
    }
    _schedule(){
      this._clearScheduler();
      if(!this._playing||!this._volume||this._hidden()||this._disposed||!this._session||this._context?.state!=='running'||this._audioSession?.state==='interrupted')return;
      const s=this._session,ctx=this._context,horizon=ctx.currentTime+.18,events=s.score.events;
      if(!s.recordingTried){s.recordingTried=true;this._loadRecording(s);}
      if(s.recording)return;
      if(!events.length)return;
      this._pruneVoices(ctx.currentTime);
      // A long callback suspension skips missed notes in one seek. Their
      // written timestamps never get squeezed into a catch-up performance.
      const earliest=ctx.currentTime-.025,elapsed=earliest-s.start;
      if(elapsed>=0){
        const cycle=Math.floor(elapsed/s.score.duration);
        if(cycle>s.cycle){s.cycle=cycle;s.eventIndex=0;}
        let low=s.eventIndex,high=events.length;
        while(low<high){const middle=(low+high)>>>1,time=s.start+s.cycle*s.score.duration+events[middle].beat*s.score.secondsPerBeat;if(time<earliest)low=middle+1;else high=middle;}
        s.eventIndex=low;
      }
      let guard=0;
      while(guard++<512) {
        if(s.eventIndex>=events.length){s.eventIndex=0;s.cycle++;}
        const event=events[s.eventIndex],time=s.start+s.cycle*s.score.duration+event.beat*s.score.secondsPerBeat;
        if(time>horizon)break;
        if(time>=ctx.currentTime-.025)this._voice(s,event,Math.max(time,ctx.currentTime+.003),event.duration*s.score.secondsPerBeat);
        s.eventIndex++;
      }
      this._timer=setTimeout(()=>this._schedule(),50);
    }
    _retire(session,fade){
      if(!session||!session.active)return;
      session.active=false;session.recordingRequest?.abort();
      if(session.recording){
        this._smoothGain(session.recording.gain.gain,0,fade);
        if(session.recording.streaming){session.recording.retireTimer=setTimeout(()=>{if(!session.active)this._releaseSession(session);},(fade+.025)*1000);}
        else try{session.recording.source.stop(this._context.currentTime+fade+.025);}catch(_){}
      }
      this._smoothGain(session.bus.gain,0,fade);
      if(session.roomBus)this._smoothGain(session.roomBus.gain,0,fade);
      const stop=this._context.currentTime+fade+.025;
      for(const voice of session.voices){voice.endTime=Math.min(voice.endTime,stop);for(const source of voice.sources){try{source.stop(stop);}catch(_){}}}
      if(!session.voices.size&&!session.recording)this._releaseSession(session);
    }
    _releaseSession(session){
      if(session.recording){
        if(session.recording.streaming){this._releaseStreaming(session.recording);session.recording=null;}
        else{
        const {source,gain}=session.recording;source.onended=null;
        try{source.stop(this._context.currentTime);}catch(_){}
        // Disconnect even if a platform rejects stopping an ended source, so
        // a replaced recording cannot retain an audible connection.
        try{source.disconnect();}catch(_){}try{gain.disconnect();}catch(_){}try{source.buffer=null;}catch(_){}
        session.recording=null;
        }
      }
      try{session.bus.disconnect();session.roomBus?.disconnect();}catch(_){}
      this._sessions.delete(session);
    }
    _finishRetiredSessions(keep=null){
      for(const session of [...this._sessions]){
        if(session.active||session===keep)continue;
        for(const voice of [...session.voices]){for(const source of voice.sources)try{source.stop(this._context.currentTime);}catch(_){}this._disconnectVoice(voice);}
        this._releaseSession(session);
      }
    }
    _disconnectVoice(voice){
      if(voice.closed)return;voice.closed=true;
      for(const node of [...voice.sources,...voice.nodes]){try{node.disconnect();}catch(_){}}
      this._voices.delete(voice);this._sourceCount=Math.max(0,this._sourceCount-voice.sources.length);
      voice.session.voices.delete(voice);
      if(!voice.session.active&&!voice.session.voices.size&&!voice.session.recording)this._releaseSession(voice.session);
    }
    _pruneVoices(now){
      // Normally onended performs this work. Also prune by audio time after a
      // throttled tab resumes; delayed callbacks must not consume the budget.
      for(const voice of this._voices)if(voice.endTime<=now)this._disconnectVoice(voice);
    }
    _ensembleWave(kind,midi){
      const ctx=this._context;if(!ctx.createPeriodicWave)return null;
      const key=kind+':'+midi;if(this._waveCache.has(key))return this._waveCache.get(key);
      const real=new Float32Array(49),imag=new Float32Array(49),hz=frequency(midi);
      const bell=(value,center,width)=>Math.exp(-.5*Math.pow((value-center)/width,2));
      for(let harmonic=1;harmonic<imag.length;harmonic++){
        let amplitude;
        if(kind==='choir'){
          const at=hz*harmonic;
          amplitude=(.75*bell(at,710,170)+.48*bell(at,1200,230)+.18*bell(at,2500,410)+.12/harmonic)/Math.pow(harmonic,.45);
          if(at>ctx.sampleRate*.45)amplitude=0;
        }else{
          const at=hz*harmonic;
          // A bowed body has broad wood resonances. The horn's bell gives
          // its upper mids a different focus at each position in its range.
          const body=kind==='brass'
            ? .42+.70*bell(at,860,430)+.37*bell(at,1800,620)
            : .33+.86*bell(at,440,160)+.51*bell(at,1040,350)+.40*bell(at,2450,510);
          amplitude=body*Math.exp(-harmonic/23)/Math.pow(harmonic,kind==='brass'?.79:.93);
          if(at>ctx.sampleRate*.45)amplitude=0;
        }
        imag[harmonic]=amplitude;
      }
      const wave=ctx.createPeriodicWave(real,imag);
      if(this._waveCache.size>=40)this._waveCache.delete(this._waveCache.keys().next().value);
      this._waveCache.set(key,wave);return wave;
    }
    _pluckBuffer(midi,kind='pluck'){
      const key=kind+':'+midi;
      if(this._pluckCache.has(key))return this._pluckCache.get(key);
      const rate=Math.min(this._context.sampleRate,32000),hz=frequency(midi),lute=kind==='shamisen';
      const buffer=this._context.createBuffer(1,Math.ceil(rate*(lute?1.85:2.55)),rate);
      const out=buffer.getChannelData(0);
      // A triangular displacement locates the plectrum on the string. A
      // fractionally tuned delay line damps its high partials on each round.
      const period=rate/hz+.5,size=Math.max(4,Math.floor(period)),fraction=period-size;
      const ring=new Float32Array(size),pluckAt=lute?.12:.21;
      let seed=midi*431+37,previous=0,dc=0,soundboard=0,prior=0;
      for(let i=0;i<size;i++){
        const phase=i/size;
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        ring[i]=.92*((phase<pluckAt?phase/pluckAt:(1-phase)/(1-pluckAt))-.5)
          +(seed/4294967296-.5)*(lute?.32:.12);
      }
      const radius=Math.exp(-1/(rate*.038)),center=lute?740:330;
      const first=2*radius*Math.cos(2*Math.PI*center/rate),second=radius*radius;
      const loss=lute?.991:.996,bodyDrive=Math.sin(2*Math.PI*center/rate)*.022;
      let pos=0,bridge=0;
      for(let i=0;i<out.length;i++){
        const raw=ring[pos],next=ring[(pos+1)%size];
        const average=(raw+next)*.5;
        ring[pos]=loss*((1-fraction)*average+fraction*previous);
        previous=average;
        pos=(pos+1)%size;
        dc+=.007*(raw-dc);
        const string=raw-dc;
        // The lute's buzzing bridge clips the positive displacement. Its
        // soundboard continues to ring briefly after each change of direction.
        const buzz=lute?Math.max(0,string-.12)*.39:0;
        const strike=string+buzz-bridge;
        bridge=string+buzz;
        const resonant=first*soundboard-second*prior+bodyDrive*strike;
        prior=soundboard;soundboard=resonant;
        const body=bridge*1.28+soundboard*.5;
        out[i]=Math.min(1,i/(rate*.0025),(out.length-i)/(rate*.018))*Math.tanh(body);
      }
      if(this._pluckCache.size>=64)this._pluckCache.delete(this._pluckCache.keys().next().value);
      this._pluckCache.set(key,buffer);
      return buffer;
    }
    _drumBuffer(kind,alternate){
      const key=kind+':'+alternate;
      if(this._drumCache.has(key))return this._drumCache.get(key);
      const [fundamental,snap,modes]=DRUM_MODELS[kind],rate=Math.min(24000,this._context.sampleRate);
      const length=Math.ceil(voiceLifetime(kind,.32)*rate),buffer=this._context.createBuffer(1,length,rate);
      const out=buffer.getChannelData(0),tuning=alternate?1.024:.989;
      let seed=kind.length*919+alternate*1613,grain=0,oldNoise=0,attack=1;
      const attackDecay=Math.exp(-1/(snap*rate));
      for(let i=0;i<length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const noise=seed/2147483648-1;
        grain+=.37*((noise-oldNoise)-grain);oldNoise=noise;
        out[i]=attack*grain*.46;
        attack*=attackDecay;
      }
      for(const [ratio,amplitude,decay] of modes){
        const omega=2*Math.PI*fundamental*tuning*ratio/rate,radius=Math.exp(-1/(rate*decay));
        const first=2*radius*Math.cos(omega),second=radius*radius;
        let previous=0,older=-Math.sin(omega)*amplitude*(alternate&&ratio>2?.86:1);
        for(let i=0;i<length;i++){
          const sample=first*previous-second*older;
          out[i]+=sample;older=previous;previous=sample;
        }
      }
      for(let i=0;i<length;i++)
        out[i]=Math.tanh(out[i]*1.23)*Math.min(1,i/(rate*.002),(length-i)/(rate*.012));
      this._drumCache.set(key,buffer);
      return buffer;
    }
    _voice(session,event,time,duration){
      const ctx=this._context;
      if(!ctx||this._disposed||!session?.active)return false;
      this._pruneVoices(ctx.currentTime);
      const velocity=clamp(Number.isFinite(event.velocity)?event.velocity:.3,0,1);
      if(!velocity)return false;
      // Count scheduled sources as well as sounding sources. Rapid scene changes
      // and repeated effects cannot create an unbounded graph on mobile devices.
      const cost=SOURCE_COST[event.type]||1;
      if(this._voices.size>=VOICE_LIMIT||this._sourceCount+cost>SOURCE_LIMIT){this._droppedVoices++;return false;}
      const sources=[],nodes=[],end=clamp(duration,.08,6),actualEnd=voiceLifetime(event.type,duration);
      const envelope=ctx.createGain();nodes.push(envelope);envelope.gain.value=0;
      const pan=ctx.createStereoPanner?ctx.createStereoPanner():ctx.createGain();
      if(pan.pan)pan.pan.value=clamp(event.pan||0,-.72,.72);nodes.push(pan);envelope.connect(pan);pan.connect(event.part==='effect'&&session.recording?this._compressor:session.bus);
      if(session.roomBus){const send=ctx.createGain();send.gain.value=ROOM_SEND[event.type]??.2;pan.connect(send);send.connect(session.roomBus);nodes.push(send);}
      const addOsc=(type,hz,gain=1,target=envelope)=>{
        const osc=ctx.createOscillator();osc.type=type;osc.frequency.setValueAtTime(hz,time);
        if(gain!==1){const g=ctx.createGain();g.gain.value=gain;nodes.push(g);osc.connect(g);g.connect(target);}else osc.connect(target);
        sources.push(osc);return osc;
      };
      const lowpass=(cutoff,target=envelope)=>{const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=Math.min(cutoff,ctx.sampleRate*.45);filter.connect(target);nodes.push(filter);return filter;};
      const swell=(level,attack,release)=>{
        attack=Math.min(attack,end*.42);release=Math.min(release,end*.35);
        envelope.gain.setValueAtTime(0,time);envelope.gain.linearRampToValueAtTime(level,time+attack);
        envelope.gain.setValueAtTime(level*.85,time+Math.max(attack,end-release));
        envelope.gain.linearRampToValueAtTime(0,time+actualEnd-.025);
      };
      if(event.type==='pluck'||event.type==='shamisen'){
        const source=ctx.createBufferSource();source.buffer=this._pluckBuffer(event.midi,event.type);source.connect(envelope);sources.push(source);
        envelope.gain.setValueAtTime(0,time);envelope.gain.linearRampToValueAtTime(velocity*(event.type==='shamisen'?.48:.58),time+.004);
        envelope.gain.exponentialRampToValueAtTime(.0001,time+actualEnd-.035);
      }else if(event.type==='flute'){
        const hz=frequency(event.midi),osc=addOsc('sine',hz*(event.part==='ornament'?.972:.989));
        addOsc('sine',hz*2,.23);addOsc('sine',hz*3,.075);
        const breath=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();breath.buffer=this._noise;breath.loop=true;filter.type='bandpass';filter.frequency.value=Math.min(hz*2.7,ctx.sampleRate*.43);gain.gain.setValueAtTime(.14,time);gain.gain.linearRampToValueAtTime(.046,time+Math.min(.07,end*.32));
        breath.connect(filter);filter.connect(gain);gain.connect(envelope);sources.push(breath);nodes.push(filter,gain);
        osc.frequency.linearRampToValueAtTime(hz,time+.045);
        // A breath attack and delayed, shallow vibrato make held phrases sing.
        for(let step=1;step<=Math.ceil(end/.11);step++){
          const offset=Math.min(end,.11*step),depth=clamp((offset-.18)/.4,0,1)*.0036;
          osc.frequency.linearRampToValueAtTime(hz*(1+Math.sin(offset*31)*depth),time+offset);
        }
        swell(velocity*.25,.048,.13);
      }else if(['strings','brass','choir'].includes(event.type)){
        const hz=frequency(event.midi),kind=event.type,wave=this._ensembleWave(kind,event.midi);
        const filter=kind==='choir'?null:lowpass(kind==='brass'?hz*6.5:hz*7.5);
        const target=filter||envelope,cents=kind==='strings'?4.5:kind==='choir'?3:1.8;
        for(const [side,gain] of [[-1,.54],[1,.46]]){
          const osc=addOsc(kind==='choir'?'triangle':'sawtooth',hz*Math.pow(2,side*cents/1200),gain,target);
          if(wave&&osc.setPeriodicWave)osc.setPeriodicWave(wave);
        }
        if(kind==='brass'){
          filter.frequency.setValueAtTime(Math.min(ctx.sampleRate*.43,hz*2.3),time);
          filter.frequency.linearRampToValueAtTime(Math.min(ctx.sampleRate*.43,hz*8.2),time+Math.min(.11,end*.3));
          filter.frequency.linearRampToValueAtTime(Math.min(ctx.sampleRate*.43,hz*4.5),time+end);
          swell(velocity*.25,event.part==='lead'?.047:.074,.14);
        }else if(kind==='choir')swell(velocity*.13,.32,.40);
        else swell(velocity*.23,event.part==='ostinato'?.024:event.part==='lead'?.075:.21,.22);
      }else if(event.type==='sho'){
        const hz=frequency(event.midi);addOsc('sine',hz);addOsc('triangle',hz*2,.24);swell(velocity*.18,.30,.30);
      }else if(event.type==='kane'){
        const hz=frequency(event.midi)*2;addOsc('sine',hz);addOsc('sine',hz*2.756,.19);addOsc('sine',hz*5.404,.045);
        envelope.gain.setValueAtTime(.0001,time);envelope.gain.linearRampToValueAtTime(velocity*.10,time+.003);envelope.gain.exponentialRampToValueAtTime(.0001,time+2.8);
      }else if(['tsuzumi','taiko','odaiko','wood'].includes(event.type)){
        const source=ctx.createBufferSource();
        source.buffer=this._drumBuffer(event.type,event.alternate||0);
        source.connect(envelope);sources.push(source);
        envelope.gain.setValueAtTime(velocity*(event.type==='wood'?.21:.48),time);
      }else if(event.type==='bell'){
        const hz=frequency(event.midi);addOsc('sine',hz);addOsc('sine',hz*2.01,.20);addOsc('sine',hz*3.98,.045);
        envelope.gain.setValueAtTime(.0001,time);envelope.gain.linearRampToValueAtTime(velocity*.16,time+.008);envelope.gain.exponentialRampToValueAtTime(.0001,time+end+1);
      }else if(event.type==='bass'){
        addOsc('sine',frequency(event.midi));addOsc('triangle',frequency(event.midi)*2,.09);
        envelope.gain.setValueAtTime(0,time);envelope.gain.linearRampToValueAtTime(velocity*.25,time+.03);envelope.gain.exponentialRampToValueAtTime(.0001,time+end);
      }else{
        const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();source.buffer=this._noise;source.loop=event.type==='cymbal';
        filter.type='highpass';filter.frequency.value=Math.min(event.type==='cymbal'?1800:4300,ctx.sampleRate*.43);nodes.push(filter);source.connect(filter);filter.connect(envelope);sources.push(source);
        envelope.gain.setValueAtTime(.0001,time);envelope.gain.linearRampToValueAtTime(velocity*(event.type==='cymbal'?.10:.045),time+.004);envelope.gain.exponentialRampToValueAtTime(.0001,time+actualEnd-.015);
      }
      const voice={sources,nodes,session,endTime:time+actualEnd,closed:false};session.voices.add(voice);this._voices.add(voice);this._sourceCount+=sources.length;let remaining=sources.length;
      for(const source of sources){
        source.onended=()=>{if(--remaining===0)this._disconnectVoice(voice);};
        source.start(time);source.stop(time+actualEnd);
      }
      return true;
    }

    playEffect(type='confirm') {
      // Effects use only an already user-started music context; never unlock audio.
      if(!this._playing||!this._volume||!this._context||this._context.state!=='running'||this._hidden()||!this._session)return;
      const t=this._context.currentTime+.005;
      const notes=type==='victory'?[72,76,79]:type==='error'?[55,53]:[74,79];
      notes.forEach((midi,i)=>this._voice(this._session,{type:'bell',midi,velocity:.17,pan:0,part:'effect',priority:PART_PRIORITY.effect},t+i*.075,.12));
    }
    async dispose(){
      if(this._disposed)return;this._disposed=true;++this._token;this._playing=false;this._daypartSync=null;
      this._clearScheduler();this._clearDaypartTimer();clearTimeout(this._pauseTimer);this._pauseTimer=null;
      for(const record of [...this._streamPreparations])this._releaseStreaming(record);
      if(typeof document!=='undefined')document.removeEventListener('visibilitychange',this._visibilityHandler);
      global.removeEventListener?.('pagehide',this._pageHideHandler);
      global.removeEventListener?.('pageshow',this._pageShowHandler);
      this._audioSession?.removeEventListener?.('statechange',this._audioSessionHandler);
      this._releasePlaybackSession();++this._outputToken;
      if(this._audioElement){this._audioElement.removeEventListener?.('ratechange',this._rateChangeHandler);this._audioElement.pause();this._audioElement.srcObject=null;this._audioElement=null;}
      for(const track of this._streamDestination?.stream?.getTracks?.()||[])track.stop();
      this._streamDestination?.disconnect();this._streamDestination=null;
      if(this._context){this._context.removeEventListener?.('statechange',this._contextStateHandler);for(const s of this._sessions)this._retire(s,0);await this._context.close().catch(()=>{});}
      for(const voice of [...this._voices])this._disconnectVoice(voice);
      for(const session of [...this._sessions])this._releaseSession(session);
      for(const node of [this._reverb,this._reverbHighpass,this._reverbLowpass,this._wet,this._compressor,this._master])try{node?.disconnect();}catch(_){}
      this._sessions.clear();this._drumCache.clear();this._pluckCache.clear();this._waveCache.clear();this._session=null;this._noise=null;
      if(this._reverb)this._reverb.buffer=null;
    }
    // Read-only score summaries permit deterministic integrity checks without audio.
    static inspect(id){
      const track=trackById.get(id);
      if(track?.recordingOnly)return {id,recordingOnly:true,duration:track.duration,eventCount:0,sections:[],instruments:[],events:[]};
      const t=byId.get(id);if(!t)throw new RangeError('Unknown track');const s=compile(t);
      return {id,duration:s.duration,eventCount:s.events.length,sections:s.sections.map(section=>({...section})),estimatedPeak:{...s.peak},voiceBudget:{voices:VOICE_LIMIT,sources:SOURCE_LIMIT},instruments:[...new Set(s.events.map(event=>event.type))],events:s.events.map(e=>({...e}))};
    }
    static daypart(date){return trackById.get(daypartTrackId(date)).scene;}
    static daypartTrackId(date){return daypartTrackId(date);}
    static automaticTrackId(scene,date){return automaticTrackId(scene,date);}
    static nextDaypartDelay(date){return nextDaypartDelay(date);}
  }
  // Each strike has a body and a faster, separately damped upper mode. The
  // pitch drop of a taiko skin differs from the almost stationary koto string.
  // Wave, attack, decay, initial pitch ratio, upper mode ratio, level, decay ratio.
  const effectTimbres={
    wood: ['sine',     .002,.067,1.24, 2.78,.46,.30],
    koto: ['triangle', .004,.305,1.015,2.01,.32,.55],
    lute: ['sawtooth', .002,.171,1.037,3.02,.25,.32],
    drum: ['sine',     .004,.268,1.64, 1.53,.43,.45],
    bell: ['sine',     .004,.430,1.003,2.72,.34,.78],
    wire: ['sine',     .011,.172,.86,  2.02,.19,.62]
  };
  // Original miniature scores. A stroke specifies instrument, MIDI note,
  // onset in milliseconds, strength and (for electronic trails) pitch glide.
  const effectScores={
    tap:      [['wood',79,0,.72]],
    navigate: [['koto',62,0,.86],['wire',69,64,.67,2]],
    open:     [['koto',62,0,.8],['koto',69,55,.88],['bell',74,105,.55]],
    close:    [['lute',69,0,.78],['wood',62,72,.68]],
    toggle:   [['wood',81,0,.65],['wire',76,36,.64,2]],
    adjust:   [['wire',76,0,.72,-1]],
    map:      [['wire',62,0,.77,7],['bell',78,108,.7]],
    select:   [['lute',74,0,.82],['wood',82,47,.61]],
    build:    [['wood',64,0,.9],['wood',69,61,.7],['drum',48,130,.98]],
    recruit:  [['lute',64,0,.86],['lute',67,65,.77],['koto',74,138,.95],['bell',81,156,.49]],
    assign:   [['wood',72,0,.72],['koto',65,79,.95],['bell',72,79,.45]],
    dispatch: [['drum',47,0,.92],['lute',62,71,.8],['wire',69,134,.75,5]],
    trade:    [['bell',81,0,.7],['wood',74,48,.72],['bell',78,104,.65]],
    message:  [['wood',83,0,.58],['bell',76,70,.8]],
    battle:   [['drum',43,0,1],['wood',68,65,.86],['drum',48,137,.98],['wire',64,145,.66,-7]],
    confirm:  [['koto',67,0,.86],['bell',74,76,.75]],
    success:  [['koto',62,0,.8],['lute',67,66,.8],['bell',74,145,.8]],
    reward:   [['bell',74,0,.72],['koto',69,60,.8],['bell',78,130,.72],['bell',81,190,.7]],
    defeat:   [['drum',41,0,.96],['lute',62,108,.76],['wire',57,195,.72,-5]],
    error:    [['wood',64,0,.78],['wire',63,42,.88,-5]],
    victory:  [['drum',50,0,.9],['koto',67,61,.8],['koto',71,121,.8],['bell',79,189,.84]]
  };
  const effectOutcomes=new Set(['build','recruit','assign','dispatch','trade','success','reward','defeat','error','victory']);
  let effectMixCurve;
  // Short interface sounds have their own output. Pausing a song or changing
  // its volume never changes this bus, and effects never start a soundtrack.
  class SengokuSoundEffects {
    static get catalog(){
      return [
        ['tap','項目を押す'], ['navigate','画面を移る'],
        ['open','詳細を開く'], ['close','詳細を閉じる'],
        ['toggle','設定を切り替える'], ['adjust','数値を調整する'],
        ['map','天下地図を開く'], ['select','城や武将を選ぶ'],
        ['build','施設を普請する'], ['recruit','武将・兵を招集する'],
        ['assign','奉行を任命する'], ['dispatch','部隊を派遣する'],
        ['trade','資源を取引する'], ['message','書状・チャット'],
        ['battle','合戦が始まる'], ['confirm','操作を確定する'],
        ['success','行動が成功する'], ['reward','報酬を受け取る'],
        ['victory','合戦に勝利する'], ['defeat','合戦から撤退する'],
        ['error','操作できない']
      ];
    }
    constructor({volume=10}={}){
      this._volume=clamp(Number(volume)||0,0,100);this._context=null;this._gain=null;this._voices=new Set();this._epoch=0;this._pending=null;this._lastPlayed=-Infinity;this._voiceActive=false;this._pageActive=true;this._disposed=false;
      this._visibilityHandler=()=>{if(this._hidden())this.stop();};
      this._pageHideHandler=()=>{this._pageActive=false;this.stop();};
      this._pageShowHandler=()=>{this._pageActive=true;};
      global.document?.addEventListener?.('visibilitychange',this._visibilityHandler);
      global.addEventListener?.('pagehide',this._pageHideHandler);global.addEventListener?.('pageshow',this._pageShowHandler);
    }
    get volume(){return this._volume;}
    _hidden(){return this._voiceActive||!this._pageActive||global.document?.hidden===true;}
    _setGain(){if(!this._gain||!this._context)return;const now=this._context.currentTime;this._gain.gain.cancelScheduledValues(now);this._gain.gain.setValueAtTime(this._hidden()?0:this._volume/100*.65,now);}
    setVolume(value){this._volume=clamp(Number(value)||0,0,100);this._setGain();if(!this._volume)this.stop();}
    setVoiceActive(value){this._voiceActive=value===true;if(this._voiceActive)return this.stop();this._setGain();return Promise.resolve();}
    _ensureContext(){
      if(this._context)return;
      const AC=global.AudioContext||global.webkitAudioContext;if(!AC)throw Error('Web Audio unavailable');
      this._context=new AC({latencyHint:'interactive'});this._gain=this._context.createGain();this._gain.connect(this._context.destination);this._setGain();
    }
    _effectOutput(){
      if(this._mix)return this._mix;
      if(this._context.createWaveShaper){
        // Keep single strokes linear through ±.36. Even twelve simultaneous
        // strikes stay below .475 before the independent volume control.
        if(!effectMixCurve){
          effectMixCurve=new Float32Array(1025);
          for(let i=0;i<effectMixCurve.length;i++){
            const x=i/512-1,excess=Math.max(0,Math.abs(x)-.36);
            effectMixCurve[i]=Math.sign(x)*(Math.min(Math.abs(x),.36)+excess/(1+excess/.14));
          }
        }
        this._mix=this._context.createWaveShaper();
        this._mix.curve=effectMixCurve;
      }else{
        this._mix=this._context.createGain();
        this._mix.gain.value=.088;
      }
      this._mix.connect(this._gain);
      return this._mix;
    }
    _release(voice){
      if(!this._voices.delete(voice))return;
      for(const source of voice.sources){source.onended=null;try{source.stop(this._context.currentTime);}catch(_){}try{source.disconnect();}catch(_){}}
      for(const node of voice.nodes)try{node.disconnect();}catch(_){}
      if(!this._voices.size&&!this._pending)this._context?.suspend().catch(()=>{});
    }
    stop(){++this._epoch;this._pending=null;for(const voice of [...this._voices])this._release(voice);return this._context?.suspend().catch(()=>{})||Promise.resolve();}
    _scheduleCue(type,start){
      const score=Object.hasOwn(effectScores,type)?effectScores[type]:effectScores.confirm;
      if(this._voices.size+score.length>12)return false;
      const ctx=this._context,started=[];
      try{
        for(const [instrument,note,offset,strength,glide=0] of score){
          const [wave,attack,decay,strikePitch,upperRatio,upperLevel,upperDecay]=effectTimbres[instrument];
          const time=start+offset/1000,hz=frequency(note),endTime=time+decay+.008;
          const voice={sources:[],nodes:[],endTime,token:this._epoch};
          this._voices.add(voice);started.push(voice);
          let output=this._effectOutput();
          if(instrument==='lute'&&ctx.createWaveShaper){
            const filter=ctx.createBiquadFilter();voice.nodes.push(filter);filter.type='lowpass';
            filter.frequency.setValueAtTime(Math.min(ctx.sampleRate*.42,hz*9),time);
            filter.frequency.exponentialRampToValueAtTime(hz*2.5,time+decay);
            filter.connect(output);output=filter;
          }
          let remaining=2;
          for(const [shape,ratio,level,length] of [[wave,1,1,decay],['sine',upperRatio,upperLevel,decay*upperDecay]]){
            const source=ctx.createOscillator();voice.sources.push(source);
            const envelope=ctx.createGain();voice.nodes.push(envelope);
            const pitch=hz*ratio,settle=time+Math.min(length*.34,.043);
            source.type=shape;source.frequency.setValueAtTime(pitch*strikePitch,time);
            source.frequency.exponentialRampToValueAtTime(pitch,settle);
            if(glide)source.frequency.exponentialRampToValueAtTime(pitch*2**(glide/12),time+length);
            const peak=.292*strength*level;
            envelope.gain.setValueAtTime(.0001,time);
            envelope.gain.linearRampToValueAtTime(peak,time+attack);
            envelope.gain.exponentialRampToValueAtTime(peak*.29,time+attack+length*.19);
            envelope.gain.exponentialRampToValueAtTime(.0001,time+length);
            source.connect(envelope);envelope.connect(output);
            source.onended=()=>{if(--remaining===0)this._release(voice);};
            source.start(time);source.stop(time+length+.008);
          }
        }
        return true;
      }catch(error){for(const voice of started)this._release(voice);throw error;}
    }
    play(type='confirm'){
      if(this._disposed||!this._volume||this._hidden())return Promise.resolve(false);
      const requestedAt=Date.now(),pending=this._pending;
      const outcome=effectOutcomes.has(type);
      if(pending&&requestedAt-pending.at<1000){
        // A result arriving during mobile audio unlock replaces the incidental
        // button sound and shares its promise, context and permission deadline.
        if(outcome&&!effectOutcomes.has(pending.type)){pending.type=type;return pending.promise;}
        return Promise.resolve(false);
      }
      const nearby=requestedAt-this._lastPlayed<70;
      if(nearby&&(!outcome||effectOutcomes.has(this._lastType)))return Promise.resolve(false);
      const request={token:++this._epoch,at:requestedAt,type};
      this._pending=request;
      if(this._context)for(const voice of [...this._voices]){
        if(voice.endTime<=this._context.currentTime||nearby&&voice.token===this._lastToken)this._release(voice);
      }
      request.promise=this._startCue(request);
      return request.promise;
    }
    async _startCue(request){
      const {token,at}=request;let deadlineTimer,timedOut=false;
      try{
        this._ensureContext();if(this._context.state!=='running'){
          const resume=Promise.resolve(this._context.resume()).then(()=>{if(timedOut||token!==this._epoch){if(!this._voices.size&&(!this._pending||this._pending.token===token))this._context.suspend().catch(()=>{});return false;}return true;});
          const resumed=await Promise.race([resume,new Promise(resolve=>{deadlineTimer=setTimeout(()=>{timedOut=true;if(token===this._epoch)++this._epoch;resolve(false);},1000);})]);if(!resumed)return false;
        }
        if(token!==this._epoch||this._disposed||!this._volume||this._hidden()||this._context.state!=='running'||Date.now()-at>1000)return false;
        this._setGain();
        if(!this._scheduleCue(request.type,this._context.currentTime+.005))return false;
        this._lastPlayed=Date.now();this._lastType=request.type;this._lastToken=token;
        return true;
      }catch(_){return false;}
      finally{clearTimeout(deadlineTimer);if(this._pending?.token===token){this._pending=null;if(!this._voices.size)this._context?.suspend().catch(()=>{});}}
    }
    async dispose(){
      if(this._disposed)return;this._disposed=true;await this.stop();
      global.document?.removeEventListener?.('visibilitychange',this._visibilityHandler);
      global.removeEventListener?.('pagehide',this._pageHideHandler);global.removeEventListener?.('pageshow',this._pageShowHandler);
      try{this._mix?.disconnect();this._gain?.disconnect();}catch(_){}if(this._context)await this._context.close().catch(()=>{});
    }
  }
  global.SengokuSoundEffects=SengokuSoundEffects;
  global.SENGOKU_MUSIC_TRACKS=TRACKS;
  global.SENGOKU_BROADCAST_TRACK=BROADCAST_TRACK;
  global.SENGOKU_CLOISTERED_TRACK=CLOISTERED_TRACK;
  global.SENGOKU_BROADCAST_PLAYLIST=BROADCAST_PLAYLIST;
  global.SengokuMusic=SengokuMusic;
})(typeof window!=='undefined'?window:globalThis);
