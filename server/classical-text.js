import {protectMessageLiterals} from './honorific-text.js';

// Court speech for outgoing player messages. The rules are compiled once, on first use.
export const convertCourtChatText = (() => {
  let rulesByFirstChar;
  const boundary = /[\s\p{P}\p{S}\uE000]/u;
  const particles = [['よね', 'のう'], ['かね', 'かのう'], ['か', 'か'], ['よ', 'ぞ'], ['ね', 'な']];

  function compileRules() {
    const rules = new Map();
    function add(forms, replacement, mode = 'end') {
      for (const form of forms.split('|')) {
        if (!rules.has(form)) rules.set(form, { form, replacement, mode });
      }
    }

    add('おはようございます|おはよう', '今朝はいかがおはする');
    add('こんにちは|こんにちわ', 'いかがおはする');
    add('こんばんは|こんばんわ', '今宵はいかがおはする');
    add('ありがとうございます|ありがとうございました|どうもありがとう|ありがとう', 'かたじけなし');
    add('よろしくお願いいたします|よろしくお願い致します|よろしくお願いします|よろしくお願い|よろしく', 'よしなに頼み奉る');
    add('はじめまして|初めまして', '初めてお目にかかり候ふ');
    add('お疲れ様でした|お疲れさまでした|お疲れ様です|お疲れさまです|お疲れ様|お疲れさま', '大儀に候ふ');
    add('すみませんでした|申し訳ありませんでした|申し訳ございません|申し訳ありません|ごめんなさい|すみません|ごめん', '許し給へ');
    add('お待ちください|お待ち下さい|少々お待ちを', 'しばし待ち給へ');
    add('はい', 'うむ', 'word');
    add('いいえ', '否', 'word');
    add('そうではありませんか|そうではないか|そうじゃないか', 'さにはあらぬか', 'demonstrative');
    add('そうですか|そうなのか', 'さにあらむや', 'demonstrative');
    add('そうです|そうだ', 'さなり', 'demonstrative');
    add('そうではありません|そうではない|そうじゃない', 'さにはあらず', 'demonstrative');
    add('かしこまりました|承知しました|了解しました|わかりました|分かりました|わかった|分かった|了解です|了解', '心得たり');
    add('わかりません|分かりません|わからない|分からない', '心得ず');
    add('おめでとうございます|おめでとう', 'めでたきことに候ふ');
    add('おやすみなさい|おやすみ', '安らかに休み給へ');
    add('また会いましょう|また会おう', 'また相まみえむ');
    add('お願いします|お願いいたします|お願い致します|お願い', '願ひ奉る');
    add('大丈夫ですか|大丈夫か', 'つつがなきや');
    add('大丈夫です|大丈夫だ|大丈夫', 'つつがなし');
    add('心配しないでください|心配しないで', '案じ給ふことなかれ');
    add('心配ありません', '案ずることなし');
    add('助かりました|助かった', 'まことに助かり候ひき');
    add('助かります|助かる', 'まことに助かり候ふ');

    // Only change a pronoun when a particle identifies its grammatical use.
    add('私の|わたしの', '我が', 'pronoun');
    add('皆さん|みなさん', '皆々', 'word');
    for (const [modern, classical] of [['私たち', '我ら'], ['わたしたち', '我ら'], ['私', '我'], ['わたし', '我'], ['あなた', 'そなた'], ['皆さん', '皆々'], ['みなさん', '皆々']]) {
      for (const particle of ['から', 'まで', 'にも', 'には', 'は', 'が', 'を', 'の', 'に', 'と', 'も', 'へ']) {
        add(modern + particle, classical + particle, 'pronoun');
      }
    }
    for (const [forms, classical] of [['とても|非常に', 'いと'], ['もう少し', 'いましばし'], ['ご一緒に|一緒に|いっしょに', 'ともに']]) {
      add(forms, classical, 'inside');
    }

    // Negative, past, progressive, request and invitation forms must stay distinct.
    function addVerb(dictionary, plainPast, te, politeStem, negativeStem, volitional, classicalStem, classicalNegative, attributive) {
      const modern = (endings, stem) => endings.split('|').map(end => stem + end).join('|');
      add(te, classicalStem + '給へ', 'finalRequest');
      add(negativeStem + 'ないで', attributive + 'ことなかれ', 'finalRequest');
      add(modern('ないでください|ないで下さい|ないでくれ', negativeStem) + '|' + dictionary + 'な', attributive + 'ことなかれ');
      add(modern('いませんでした|いなかった', te), classicalStem + 'てをらざりき');
      add(modern('いませんか|いないか', te), classicalStem + 'てをらぬか');
      add(modern('いません|いないです|いない', te), classicalStem + 'てをらず');
      add(modern('いました|いた', te), classicalStem + 'てをりき');
      add(modern('います|いる', te), classicalStem + 'てをり');
      add(modern('いますか|いるか', te), classicalStem + 'てをるや');
      add(modern('くれますか|くれるか', te), classicalStem + '給ふや');
      add(modern('ください|下さい|くれ', te), classicalStem + '給へ');
      add(modern('ほしいです|欲しいです|ほしい|欲しい', te), classicalStem + '給ふことを願ふ');
      add(modern('ませんでした', politeStem) + '|' + negativeStem + 'なかった', classicalNegative + 'ざりき');
      add(politeStem + 'ませんか|' + negativeStem + 'ないか', classicalNegative + 'ぬか');
      add(politeStem + 'ません|' + modern('ないです|ない', negativeStem), classicalNegative + 'ず');
      add(politeStem + 'ましょう|' + volitional, classicalNegative + 'む');
      add(politeStem + 'ました|' + plainPast, classicalStem + 'たり');
      add(politeStem + 'ます|' + dictionary, classicalStem + '候ふ');
    }

    // 五段 verbs share these stems. う verbs use historical は・ひ in the output.
    const rows = [
      ['く', 'か', 'き', 'いて', 'こ', '聞 書 向 動 届 築'],
      ['ぐ', 'が', 'ぎ', 'いで', 'ご', '急 防 稼 継'],
      ['す', 'さ', 'し', 'して', 'そ', '話 渡 戻 探 返 目指'],
      ['つ', 'た', 'ち', 'って', 'と', '待 立 持 勝 放'],
      ['ぶ', 'ば', 'び', 'んで', 'ぼ', '呼 運 選 結 並'],
      ['む', 'ま', 'み', 'んで', 'も', '頼 読 進 組 休 望'],
      ['る', 'ら', 'り', 'って', 'ろ', '送 守 参 戻 集ま 入 帰 走 取 作 残 乗 知 掘'],
      ['う', 'わ', 'い', 'って', 'お', '会 向か 戦 思 言 誘 手伝 願 使 買 従 行な'],
    ];
    const imperativeEndings = {'く':'け', 'ぐ':'げ', 'す':'せ', 'つ':'て', 'ぶ':'べ', 'む':'め', 'る':'れ', 'う':'え'};
    for (const [ending, negative, polite, teEnding, vol, roots] of rows) {
      for (const root of roots.split(' ')) {
        const te = root + teEnding;
        const classicalStem = root + (ending === 'う' ? 'ひ' : polite);
        add(root + imperativeEndings[ending], classicalStem + '給へ', 'imperative');
        const past = te.slice(0, -1) + (te.endsWith('で') ? 'だ' : 'た');
        addVerb(root + ending, past, te, root + polite, root + negative, root + vol + 'う',
          classicalStem, root + (ending === 'う' ? 'は' : negative), root + (ending === 'う' ? 'ふ' : ending));
      }
    }
    add('行け', '行き給へ', 'imperative');
    add('来い', '来給へ', 'imperative');
    addVerb('行く', '行った', '行って', '行き', '行か', '行こう', '行き', '行か', '行く');
    addVerb('来る', '来た', '来て', '来', '来', '来よう', '来', '来', '来る');
    for (const [stem, attributive] of [['助け', '助くる'], ['届け', '届くる'], ['攻め', '攻むる'], ['備え', '備ふる'], ['集め', '集むる'], ['始め', '始むる'], ['受け', '受くる'], ['見', '見る'], ['出', '出づる'], ['決め', '定むる']]) {
      const classical = stem === '備え' ? '備へ' : stem === '決め' ? '定め' : stem === '出' ? '出で' : stem;
      add(stem + 'ろ', classical + '給へ', 'imperative');
      addVerb(stem + 'る', stem + 'た', stem + 'て', stem, stem, stem + 'よう', classical, classical, attributive);
    }
    // Limiting する to known compounds avoids mistaking 話しません for a する verb.
    for (const noun of '出陣 出発 到着 進軍 撤退 撤収 帰還 待機 合流 集合 参加 占領 攻撃 防衛 援護 支援 偵察 派遣 強化 任命 解任 徴税 連絡 報告 確認 同意 失礼 お願い'.split(' ')) {
      add(noun + 'しろ|' + noun + 'せよ', noun + 'し給へ');
      addVerb(noun + 'する', noun + 'した', noun + 'して', noun + 'し', noun + 'し', noun + 'しよう',
        noun + 'し', noun + 'せ', noun + 'する');
    }
    for (const [adjective, classical] of [['嬉しい', 'うれし'], ['うれしい', 'うれし'], ['悲しい', '悲し'], ['楽しい', '楽し'], ['難しい', '難し'], ['強い', '強し'], ['弱い', '弱し'], ['早い', '早し'], ['速い', '速し'], ['よい', 'よし'], ['良い', 'よし']]) {
      add(adjective + 'ですか|' + adjective + 'か', adjective.slice(0, -1) + 'きや');
      add([adjective + 'です', adjective].join('|'), classical);
    }
    add('ではありませんか|じゃありませんか|ではないか|じゃないか', 'にあらぬか', 'nominalNegative');
    add('ではありませんでした|じゃありませんでした|ではなかった|じゃなかった', 'にあらざりき', 'nominalNegative');
    add('ではありません|じゃありません|ではない|じゃない', 'にあらず', 'nominalNegative');
    add('ありませんでした', 'あらざりき');
    add('ありませんか', 'あらぬか');
    add('ありません', 'あらず');
    add('あります', 'あり');
    add('でしたか', 'に候ひしや');
    add('でした', 'に候ひき');
    add('でしょうか', 'ならむか');
    add('でしょう|だろう', 'ならむ', 'noun');
    add('です', 'に候ふ', 'copula');
    add('だ', 'なり', 'noun');
    add('でしたが|でしたけれど', 'に候ひしかど', 'inside');
    add('ですから|ですので', 'なれば', 'inside');
    add('ですが|ですけれど', 'なれど', 'inside');
    add('してください|して下さい', 'し給へ');
    add('ください|下さい', '賜りたし', 'object');
    // Other verb stems can retain their lexical meaning with the polite auxiliary 候ふ.
    for (const particle of ['て', 'で']) {
      add(particle + 'いますか|' + particle + 'いるか', particle + 'をるや');
      add(particle + 'いませんでした|' + particle + 'いなかった', particle + 'をらざりき');
      add(particle + 'いません|' + particle + 'いない', particle + 'をらず');
      add(particle + 'いました|' + particle + 'いた', particle + 'をりき');
      add(particle + 'います|' + particle + 'いる', particle + 'をり');
    }
    add('ませんでした', '候はざりき', 'stem');
    add('ませんか', '候はぬか', 'stem');
    add('ません', '候はず', 'stem');
    add('ました', '候ひき', 'stem');
    add('ましょう', '候はむ', 'stem');
    add('ます', '候ふ', 'stem');

    const buckets = new Map();
    for (const rule of rules.values()) {
      if (!buckets.has(rule.form[0])) buckets.set(rule.form[0], []);
      buckets.get(rule.form[0]).push(rule);
    }
    for (const bucket of buckets.values()) bucket.sort((a, b) => b.form.length - a.form.length);
    return buckets;
  }

  function convertSegment(segment) {
    let output = '';
    let index = 0;
    while (index < segment.length) {
      const start = index;
      for (const { form, replacement, mode } of rulesByFirstChar.get(segment[index]) || []) {
        if (!segment.startsWith(form, index)) continue;
        const previous = segment[index - 1] || '';
        // 手入れ and 取り立て are nouns containing the same kana as an imperative.
        if (mode === 'imperative' && previous && !boundary.test(previous) && !/[はがもとをへのにでてくぐ]/u.test(previous)) continue;
        if (mode === 'nominalNegative' && /[のん]/u.test(previous)) continue;
        if (mode === 'word' && previous && !boundary.test(previous) && !/[はがもとをへのに]/u.test(previous)) continue;
        if (mode === 'pronoun' && /[\p{sc=Han}\p{sc=Katakana}A-Za-z0-9々ー]/u.test(previous)) continue;
        if (mode === 'stem' && !/[\p{sc=Han}ぁ-ん]/u.test(previous)) continue;
        if (mode === 'copula' && previous === 'い') continue;
        if (mode === 'noun' && !/[\p{sc=Han}\p{sc=Katakana}々ー]/u.test(previous)) continue;
        if (mode === 'object' && previous !== 'を') continue;
        let end = index + form.length;
        let suffix = '';
        const atBoundary = pos => pos === segment.length || boundary.test(String.fromCodePoint(segment.codePointAt(pos)));
        if (mode !== 'inside' && mode !== 'pronoun' && !atBoundary(end)) {
          const particle = particles.find(([modern]) => segment.startsWith(modern, end) && atBoundary(end + modern.length));
          if (!particle) continue;
          suffix = particle[1];
          end += particle[0].length;
        }
        // 待って。 is a request. 待って、向かいます。 joins two actions.
        if (mode === 'finalRequest') {
          if (!/^\s*(?:$|[。.!！?？…]|[\p{S}\p{M}\s]+$)/u.test(segment.slice(end))) continue;
          if (suffix === 'な' || suffix === 'ぞ') suffix = replacement.endsWith('給へ') ? 'かし' : '';
        }
        // Attached そう can express appearance or hearsay. Preserve the complete
        // original ending so the copula cannot be rewritten as an independent noun.
        if (mode === 'demonstrative' && previous && !boundary.test(previous)) {
          output += segment.slice(index, end);
        } else if (replacement.endsWith('ず') && (suffix === 'ぞ' || suffix.startsWith('か'))) {
          output += replacement.slice(0, -1) + 'ぬ' + suffix;
        } else {
          output += replacement + suffix;
        }
        index = end;
        break;
      }
      if (index === start) output += segment[index++];
    }
    return output;
  }

  return function convertCourtChatText(text, protectedMentions = []) {
    const source = String(text ?? '');
    if (!source.trim()) return source;
    if (!rulesByFirstChar) rulesByFirstChar = compileRules();
    const {masked, restore} = protectMessageLiterals(source, protectedMentions);
    return restore(convertSegment(masked));
  };
})();
