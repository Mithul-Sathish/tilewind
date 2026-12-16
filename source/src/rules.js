/* =========================================================
   THE RULES PAGES (How to play). Plain words, one name per thing, each word explained the first time. See WRITING.md.
   ========================================================= */
const T = (...ts) => rowHTML(ts);
const LESSONS = [
  { title:'How to win', body:() => `
    <p class="big">Be the first to collect 4 sets and 1 pair. That's 14 tiles.</p>
    ${rowHTML([0,1,2,null,13,14,15,null,24,24,24])}${rowHTML([31,31,31,null,27,27])}
    <p>Four players take turns. On your turn, you draw one tile, then throw one tile away. Keep the tiles that help you make sets.</p>
    <div class="tbl-wrap"><table class="cmp">
      <tr><td><b>Chow</b></td><td>3 numbers in a row, all one suit</td><td>${T(10,11,12)}</td></tr>
      <tr><td><b>Pung</b></td><td>3 of the same tile</td><td>${T(31,31,31)}</td></tr>
      <tr><td><b>Kong</b></td><td>4 of the same tile</td><td>${T(5,5,5,5)}</td></tr>
      <tr><td><b>Pair</b></td><td>2 of the same tile</td><td>${T(27,27)}</td></tr></table></div>
    <p class="small">It's a bit like the card game rummy, but with tiles.</p>` },
  { title:'The tiles', body:() => `
    <p><b>Dots:</b> count the circles. The numbers go from 1 to 9.</p>${rowHTML([9,10,11,12,13,14,15,16,17])}
    <p><b>Bamboo:</b> count the sticks. The 1 is a bird.</p>${rowHTML([18,19,20,21,22,23,24,25,26])}
    <p><b>Characters:</b> read the Chinese number on top. 一 1, 二 2, 三 3, 四 4, 五 5, 六 6, 七 7, 八 8, 九 9.</p>${rowHTML([0,1,2,3,4,5,6,7,8])}
    <p><b>Winds and Dragons:</b> they have no numbers, so they can't be in a Chow. Each one only matches itself.</p>${rowHTML([27,28,29,30,null,31,32,33])}
    <p><b>Flowers and Seasons:</b> bonus tiles. When you get one, it is set aside and you draw another tile. One whose number matches your seat doubles your points.</p>${rowHTML([34,35,36,37,null,38,39,40,41])}
    <p class="small">There are 4 copies of every tile, plus 8 bonus tiles: 144 tiles in all. Tip: hold any tile to see its name.</p>` },
  { title:'Sets', body:() => `
    <div class="grp-list">
      <div class="grp"><b>Chow</b>${T(19,20,21)}<span>3 numbers in a row, all in the same suit.</span></div>
      <div class="grp"><b>Pung</b>${T(14,14,14)}<span>3 of the same tile. Any tile works.</span></div>
      <div class="grp"><b>Kong</b>${T(32,32,32,32)}<span>4 of the same tile. It counts as one set, and you draw an extra tile.</span></div>
      <div class="grp"><b>Pair</b>${T(6,6)}<span>2 of the same tile. A winning hand has exactly one.</span></div>
    </div>`,
    quiz:{ q:'Which one is a Chow?', opts:[[[3,4,5],'Yes! 4, 5, 6, all Characters.',true],[[12,21,3],'Not quite. These are from three different suits.',false],[[27,28,29],'Not quite. Winds have no numbers, so they can\'t make a Chow.',false]] } },
  { title:'Winning hands', body:() => `
    <p class="big">4 sets + 1 pair = 14 tiles</p>
    ${rowHTML([0,1,2,null,13,14,15,null,24,24,24])}${rowHTML([31,31,31,null,27,27])}
    <p>One special hand also wins: <b>Seven Pairs</b>, made of 7 different pairs. It's worth a lot of points.</p>
    ${rowHTML([1,1,null,9,9,null,16,16,null,20,20])}${rowHTML([25,25,null,28,28,null,33,33])}`,
    quiz:{ q:'Which hand wins?', opts:[[[9,10,11,18,18,18,4,5,6,30,30,30,32,32],'Yes! Four sets and a pair.',true],[[9,10,11,18,18,18,4,5,7,30,30,30,32,32],'Not quite. Look at the Characters: 5, 6 and 8 are not in a row.',false]] } },
  { title:'Your turn', body:() => `
    <div class="grp-list">
      <div class="grp"><b>1. Draw</b><span>You get a new tile from the wall. It appears at the right end of your hand.</span></div>
      <div class="grp"><b>2. Check</b><span>Do your 14 tiles make 4 sets and a pair? Then press <b>Win!</b></span></div>
      <div class="grp"><b>3. Throw away</b><span>Pick one tile to throw away: tap it twice, or drag it up.</span></div>
    </div>
    <p><b>Throw away tiles that don't fit with anything first,</b> like a lone Wind. Keep tiles that are close together, like 4 and 5.</p>
    ${rowHTML([29,null,12,13])}
    <p class="small">With a keyboard: use the arrow keys to pick a tile, and Enter to throw it away.</p>` },
  { title:'Taking a thrown tile', body:() => `
    <p>When another player throws away a tile you can use, buttons appear. Press one to take the tile and make a set. Press <b>Pass</b> to skip it.</p>
    <div class="grp-list">
      <div class="grp"><b>Pung, Kong</b><span>You can take the tile from any player.</span></div>
      <div class="grp"><b>Chow</b><span>You can only take the tile from the player on your left.</span></div>
      <div class="grp"><b>Win!</b><span>You can take your winning tile from any player.</span></div>
    </div>
    <p>If two players want the same tile, a win beats a Pung, and a Pung beats a Chow.</p>
    <p class="small">A set made with a taken tile moves to the end of your rack for everyone to see. Your hand then can't get the ×2 Hidden hand bonus (for sets made only from tiles you drew).</p>` },
  { title:'Points', body:() => `
    <p class="big">Every win is worth 10 points. Each bonus doubles it.</p>
    <div class="tbl-wrap"><table class="cmp pts"><tr><th>Bonus</th><th>Worth</th></tr>
      <tr><td>Own draw: you drew the winning tile yourself</td><td>×2</td></tr>
      <tr><td>Hidden hand: you took no thrown tiles</td><td>×2</td></tr>
      <tr><td>All Chows: every set is a run</td><td>×2</td></tr>
      <tr><td>A Pung of Dragons, of your seat wind, or of the round wind</td><td>×2 each</td></tr>
      <tr><td>A Flower or Season that matches your seat</td><td>×2 each</td></tr>
      <tr><td>A Kong</td><td>×2 each</td></tr>
      <tr><td>Winning with the last tile of the wall, or with the extra tile after a Kong</td><td>×2</td></tr>
      <tr><td>All Pungs: no runs at all</td><td>×8</td></tr>
      <tr><td>Half Flush: one suit, plus Winds or Dragons</td><td>×8</td></tr>
      <tr><td>Seven Pairs</td><td>×16</td></tr>
      <tr><td>Full Flush: every tile from one suit</td><td>×64</td></tr>
      <tr><td>Only Winds and Dragons</td><td>Top score</td></tr></table></div>
    <p>Example: if your only bonus is three Red Dragons, your hand is worth 10 × 2 = 20 points. The most one hand can score is 1,280 points.</p>
    <p class="small">Your seat wind is the Wind on your name plate. The round wind is shown in the middle of the table. If you draw the winning tile yourself, you win the hand's points from all three players. If someone throws away your winning tile, only that player loses points, but they lose double.</p>` },
  { title:'Five tips', body:() => `
    <ol>
      <li><b>Throw away lone Winds and Dragons early.</b> But keep them if you have two of the same.</li>
      <li><b>Keep tiles that are close together.</b> A 4 and 5 can become a Chow with a 3 or a 6.</li>
      <li><b>Lots of tiles from one suit?</b> Try for a Flush. It's worth a lot.</li>
      <li><b>Does another player have three sets face up?</b> They're close to winning, so be careful what you throw.</li>
      <li><b>Stuck?</b> Press the light bulb button, or the H key, for a hint.</li>
    </ol>` }
];
