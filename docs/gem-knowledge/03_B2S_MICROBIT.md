# V3 実機と仮想基板

micro:bit V2 に B2SV3.hex 1.0.3 を一度転送。転送は前のプログラムを上書きする。同版なら再転送不要。PCのChromeとデータ対応USBで接続、Web Serialで許可し実機同期中を確認。Bluetoothペアリング不要。作品はブラウザで動き、USBを抜いて単独で継続できない。仮想のみでは実物への出力はない。MicroBit More、無線、重量センサ、超音波距離センサ、基板音楽は標準読込済み。

## 端子・センサ・機器の意味

micro:bit Moreの拡張IDは `microbitMore`。標準micro:bit拡張のID `microbit` とは別で、opcode・端子メニューを交換できない。

| 機能 | 現行の表現・値 | 注意 |
|---|---|---|
| 加速度X/Y/Z | `microbitMore_getAcceleration({AXIS:"x"})`。`"x","y","z","absolute"` | motion-parser.jsで1g相当を1000へ換算。absoluteはベクトル大きさを丸める。機器未接続で0が返る経路があり、0を静止の証拠にしない |
| 明るさ | `microbitMore_getLightLevel({})` | 端末値0〜255を百分率へ換算、小数1桁。授業のしきい値を0〜255のまま使わない |
| 温度 | `microbitMore_getTemperature({})` | 摂氏の機器読取値。室温の精密測定値とは扱わない |
| 音入力 | `microbitMore_getSoundLevel({})` | micro:bit側のマイクを有効化して0〜100相当へ換算。PCマイクやSpeech2Scratchとは別 |
| ボタン | `NAME:"A"` / `"B"`、イベント`"DOWN","UP","CLICK"` | `isButtonPressed`は状態、whenButtonEventはイベント |
| タッチ | `NAME:"LOGO","P0","P1","P2"` | PIN欄とは保存値が異なる。機種・ファームウェアに依存 |
| デジタル・PWM・サーボ | `PIN:"0","1","2","8","12","13","14","15","16"` | 物理端子P0/P1/...。配列の添字や接続の通し番号ではない。`PIN:"P1"`は不正メニュー |
| アナログ入力 | `PIN:"0","1","2"` | 物理P0〜P2。readAnalogInの値を `round(level*1000/1024)/10` へ換算。0〜1023をそのまま返す仕様ではない |
| PWM出力 | `setAnalogOut`の`LEVEL` | parseInt後0〜100へ制限しPWM 0〜1024へ換算。アナログ電圧のDAC命令ではない |
| サーボ | `setServo`の`ANGLE` | parseInt後0〜180へ制限。`PIN`はフィールド、`ANGLE`は値入力。上流getInfoにはRANGE/CENTERの宣言があるが、現行B2Sのworkspace入力・フィールドにはないため追加しない |
| デジタル出力 | `LEVEL:"false"` / `"true"` | toolboxのmenu保存値はこの文字列。実装ではtrue/数値等も解釈するがGemは正規保存値を使う |
| 音出力 | `playTone({FREQ:...,VOL:...})` / `stopTone({})` | PCの音ブロックとは別。周波数・音量の値入力 |
| 方位・傾き・磁気 | getCompassHeading/getPitch/getRoll/getMagneticForce | 方位は0〜359度、pitch/rollは度。日本語採取ではgetMagneticForceのAXISフィールドは"x","y","z","absolute"。英語状態の採取ではAXISなしだったため、現在の言語・仕様に合わせる |

LEDマトリクス `displayMatrix` と外付けLEDのGPIO出力は別。matrixは25セルの専用shadowを使う。
端子イベントは `listenPinEventType` でイベント種類を設定し、`whenPinEvent` / `getPinEventValue` を使用する。パルス・エッジの物理挙動は実機未検証。

## 重量センサ
B2SV3と対応するMini Scales。接続を b2sscale_connected で判定してから b2sscale_weight で g を取得。0 gと未接続を分ける。風袋引きは安定後に b2sscale_tare を1回。ループで連続実行しない。旧メーカー文の weight は互換用ラベルで、無線とは別。表示、計測、送信のコードは07参照。

## 無線
PCと基板はUSB、基板同士は無線。仮想のみでは同じ作品を別VMで2台実行。役割の違う2作品なら実機は各PCに1台ずつつなぎ、A用とB用を別々に反映する。両方の旗で開始。グループ0〜255を合わせる。初期グループ1、送信強度0〜7で初期6。送信処理の表示は相手への到達保証ではない。
- 数値 sendNumber → whenNumber の中で number。有限の数値。0も有効。
- 文字列 sendString → whenString の中で text。UTF-8で19バイトまで。
- 名前と数値 sendValue → whenValue の中で name を照合して value。名前はUTF-8で8バイトまで。日本語の多くは1文字3バイト。切り捨てず短い表記を相談。
- 全ての正式名に b2sradio_ が付く。受信イベントは独立した塊。strength は受信の電波強度dBmで、送信設定とは異なる。仮想値は教材用。受信なしを数値0だけで決めない。連送には待ち時間、返信には役割・名前判定、危険出力には通信途絶時の停止を設計。個人情報を送らない。

## 基板音楽
micro:bit V2内蔵スピーカー向け。単音。次の演奏や休符で前の音を中断する。MODE は "wait"（完了後に次へ）または "background"（次へすぐ進む）。連続した音階には wait。休符も拍指定。テンポ30〜300 BPM、初期120、1拍は60÷BPM秒。音量0〜100%、初期60。BEATS はメニュー文字列。任意の周波数は playHz。鳴らし続ける startTone には停止手順を用意。
音名 C D E F G A B は ド レ ミ ファ ソ ラ シ。半音は #、C3〜C6、真ん中のドはC4、A4は440Hz。メロディのSONGは空白区切りで半拍ずつ、休符は - 。8マス編集、文字入力は最大64音。メロディは独自のBPM指定。端末の試聴、Scratch音楽 music_、音 sound_ と区別。

【超音波距離センサ HC-SR04】
「Sonar」「Sonor」「超音波で距離」にはV3標準のb2ssonarを使う。共通HEX 1.0.3で実機測距の報告あり。追加拡張やHEX更新は不要。V3の「超音波距離センサ」でcmを測れる。TrigとEchoはP0・P1・P2から異なる2端子を専用に使う。仮想基板はTrig=P0、Echo=P1。5V版HC-SR04は外部5V電源・共通GND・Echoの電圧変換が必要。Echoをmicro:bitへ直結しない。
実機の端子が未指定ならTrigとEchoを確認する。確認前でも仮想用と明記して例を出せる。サーボなどと端子を共有しない。
緑の旗で scratch.b2ssonar_start({TRIG:"P0",ECHO:"P1"}); を一度実行。指定された端子に合わせる。ループ内で開始を繰り返さない。終了時は scratch.b2ssonar_stop({}); か赤い停止。
scratch.b2ssonar_valid({}) が真のときだけ scratch.b2ssonar_distance({}) をcmとして使う。無効時は0。未測定・欠測・停止を0 cmの物体と扱わない。無効時の出力も明示する。
20 cm未満は scratch.b2ssonar_near({CM:20})、20 cm超は scratch.b2ssonar_far({CM:20})。20 cmちょうどと欠測時は両方とも偽。「以下」「以上」はvalidと組み合わせて境界を含める。nearが偽でも遠いとは限らない。


## V3の命令索引

V3 日本語版。索引は構文そのものではない。正式名の前に scratch. を付け、全キーを1つのオブジェクトに入れる。先頭はイベント、末尾の後に命令を置かない。条件は真偽を返す。名称に含まれるP0・ボタンAなどは表示例で、指定値は右のキーで選ぶ。固定欄の候補は1つだけを保存値の型で指定。配列・山括弧・説明文は出力しない。処理列は ()=>{...}。math_number 等は数値、text は文字列、matrix は25桁の文字列。補助は対応する入力内だけで使い、単独の命令にしない。動的な素材・Class・対象名は現在の作品と仕様で確認する。

### b2smusic

- 命令 `b2smusic_changeTempo` テンポを [DELTA] ずつ変える ｜ DELTA〈math_number〉
- 値 `b2smusic_frequency` [NOTE] の周波数 (Hz) ｜ NOTE〈固定 ["C3","C#3","D3","D#3","E3","F3","F#3","G3","G#3","A3","A#3","B3","C4","C#4","D4","D#4","E4","F4","F#4","G4","G#4","A4","A#4","B4","C5","C#5","D5","D#5","E5","F5","F#5","G5","G#5","A5","A#5","B5","C6"]〉
- 命令 `b2smusic_melody` メロディ [SONG] をテンポ [BPM] で鳴らす [MODE] ｜ SONG〈text〉 ・ BPM〈math_number〉 ・ MODE〈固定 ["wait","background"]〉
- 命令 `b2smusic_playHz` [HZ] Hz を [BEATS] 拍鳴らす [MODE] ｜ HZ〈math_number〉 ・ BEATS〈固定 ["1/8","1/4","1/2","3/4","1","1.5","2","3","4","8"]〉 ・ MODE〈固定 ["wait","background"]〉
- 命令 `b2smusic_playNote` [NOTE] を [BEATS] 拍鳴らす [MODE] ｜ NOTE〈固定 ["C3","C#3","D3","D#3","E3","F3","F#3","G3","G#3","A3","A#3","B3","C4","C#4","D4","D#4","E4","F4","F#4","G4","G#4","A4","A#4","B4","C5","C#5","D5","D#5","E5","F5","F#5","G5","G#5","A5","A#5","B5","C6"]〉 ・ BEATS〈固定 ["1/8","1/4","1/2","3/4","1","1.5","2","3","4","8"]〉 ・ MODE〈固定 ["wait","background"]〉
- 命令 `b2smusic_rest` [BEATS] 拍休む ｜ BEATS〈固定 ["1/8","1/4","1/2","3/4","1","1.5","2","3","4","8"]〉
- 命令 `b2smusic_setTempo` テンポを [BPM] BPM にする ｜ BPM〈math_number〉
- 命令 `b2smusic_setVolume` 基板の音量を [LEVEL] % にする ｜ LEVEL〈math_number〉
- 命令 `b2smusic_startTone` [HZ] Hz の音を鳴らし続ける ｜ HZ〈math_number〉
- 命令 `b2smusic_stop` 基板の音を止める ｜ {}
- 値 `b2smusic_tempo` テンポ (BPM) ｜ {}
- 値 `b2smusic_volume` 基板の音量 (%) ｜ {}

### b2sradio

- 値 `b2sradio_name` 受け取った名前 ｜ {}
- 値 `b2sradio_number` 受け取った数値 ｜ {}
- 命令 `b2sradio_sendNumber` 無線で数値 [VALUE] を送る ｜ VALUE〈math_number〉
- 命令 `b2sradio_sendString` 無線で文字列 [TEXT] を送る ｜ TEXT〈text〉
- 命令 `b2sradio_sendValue` 無線で [NAME] ＝ [VALUE] を送る ｜ NAME〈text〉 ・ VALUE〈math_number〉
- 命令 `b2sradio_setGroup` 無線のグループを [GROUP] にする ｜ GROUP〈math_number〉
- 命令 `b2sradio_setPower` 送信の強さを [POWER] にする（0～7） ｜ POWER〈math_number〉
- 値 `b2sradio_strength` 受信した電波の強さ（dBm） ｜ {}
- 値 `b2sradio_text` 受け取った文字列 ｜ {}
- 値 `b2sradio_value` 名前と一緒に受け取った数値 ｜ {}
- 先頭 `b2sradio_whenNumber` 無線で数値を受け取ったとき ｜ {}
- 先頭 `b2sradio_whenString` 無線で文字列を受け取ったとき ｜ {}
- 先頭 `b2sradio_whenValue` 無線で名前と数値を受け取ったとき ｜ {}

### b2sscale

- 条件 `b2sscale_connected` 重量センサがつながっている ｜ {}
- 命令 `b2sscale_tare` 今の重さを 0 g にする ｜ {}
- 値 `b2sscale_weight` 重さ（g） ｜ {}

### b2ssonar

- 値 `b2ssonar_distance` 距離（cm） ｜ {}
- 条件 `b2ssonar_far` 距離が [CM] cm より遠い ｜ CM〈math_number〉
- 条件 `b2ssonar_near` 距離が [CM] cm より近い ｜ CM〈math_number〉
- 命令 `b2ssonar_start` Trig [TRIG] Echo [ECHO] で測定を開始する ｜ TRIG〈固定 ["P0","P1","P2"]〉 ・ ECHO〈固定 ["P0","P1","P2"]〉
- 命令 `b2ssonar_stop` 測定を停止する ｜ {}
- 条件 `b2ssonar_valid` 距離を測定できている ｜ {}

### microbitMore

- 命令 `microbitMore_displayClear` 画面を消す。 ｜ {}
- 命令 `microbitMore_displayMatrix` パターン ? を表示する。 ｜ MATRIX〈matrix〉
- 命令 `microbitMore_displayText` 文字 ? を ? ミリ秒間隔で流す。 ｜ TEXT〈text〉 ・ DELAY〈math_number〉
- 値 `microbitMore_getAcceleration` 加速度 x。 ｜ AXIS〈固定 ["x","y","z","absolute"]〉
- 値 `microbitMore_getAnalogValue` ピン P0 のアナログレベル。 ｜ PIN〈固定 ["0","1","2"]〉
- 値 `microbitMore_getCompassHeading` 北からの角度。 ｜ {}
- 値 `microbitMore_getDataLabeled` ラベル ? のデータ。 ｜ LABEL〈text〉
- 値 `microbitMore_getLightLevel` 明るさ。 ｜ {}
- 値 `microbitMore_getMagneticForce` 磁力 x。 ｜ AXIS〈固定 ["x","y","z","absolute"]〉
- 値 `microbitMore_getPinEventValue` ピン P0 の ローパルスの期間。 ｜ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉 ・ EVENT〈固定 ["PULSE_LOW","PULSE_HIGH","FALL","RISE"]〉
- 値 `microbitMore_getPitch` ピッチ。 ｜ {}
- 値 `microbitMore_getRoll` ロール。 ｜ {}
- 値 `microbitMore_getSoundLevel` 音の大きさ。 ｜ {}
- 値 `microbitMore_getTemperature` 温度。 ｜ {}
- 条件 `microbitMore_isButtonPressed` ボタン A が押されている。 ｜ NAME〈固定 ["A","B"]〉
- 条件 `microbitMore_isPinHigh` ピン P0 がハイである。 ｜ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉
- 条件 `microbitMore_isPinTouched` ピン ロゴ がタッチされている。 ｜ NAME〈固定 ["LOGO","P0","P1","P2"]〉
- 命令 `microbitMore_listenPinEventType` ピン P0 の イベントを受けない。 ｜ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉 ・ EVENT_TYPE〈固定 ["NONE","ON_PULSE","ON_EDGE"]〉
- 命令 `microbitMore_playTone` ? Hzの音を ? %の大きさで鳴らす。 ｜ FREQ〈math_number〉 ・ VOL〈math_number〉
- 命令 `microbitMore_sendData` micro:bit へデータ ? にラベル ? を付けて送る。 ｜ DATA〈text〉 ・ LABEL〈text〉
- 命令 `microbitMore_setAnalogOut` ピン P0 をアナログ出力 ? %にする。 ｜ LEVEL〈math_number〉 ・ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉
- 命令 `microbitMore_setDigitalOut` ピン P0 をデジタル出力 ? にする。 ｜ LEVEL〈入力内の補助 microbitMore_menu_digitalValueMenu(digitalValueMenu) ["false","true"]〉 ・ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉
- 命令 `microbitMore_setPullMode` ピン P0 を 開放 入力にする。 ｜ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉 ・ MODE〈固定 ["NONE","UP","DOWN"]〉
- 命令 `microbitMore_setServo` ピン P0 をサーボ ? 度にする。 ｜ ANGLE〈math_number〉 ・ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉
- 命令 `microbitMore_stopTone` 音を止める。 ｜ {}
- 先頭 `microbitMore_whenButtonEvent` ボタン A が 押された とき。 ｜ NAME〈固定 ["A","B"]〉 ・ EVENT〈固定 ["DOWN","UP","CLICK"]〉
- 先頭 `microbitMore_whenConnectionChanged` micro:bit と つながった とき。 ｜ STATE〈固定 ["connected","disconnected"]〉
- 先頭 `microbitMore_whenDataReceived` micro:bit からラベル ? のデータを受け取ったとき。 ｜ LABEL〈text〉
- 先頭 `microbitMore_whenGesture` 上へ傾いた とき。 ｜ GESTURE〈固定 ["TILT_UP","TILT_DOWN","TILT_LEFT","TILT_RIGHT","FACE_UP","FACE_DOWN","FREEFALL","G3","G6","G8","SHAKE"]〉
- 先頭 `microbitMore_whenPinEvent` ピン P0 で ローパルス イベントが起きたとき。 ｜ PIN〈固定 ["0","1","2","8","12","13","14","15","16"]〉 ・ EVENT〈固定 ["PULSE_LOW","PULSE_HIGH","FALL","RISE"]〉
- 先頭 `microbitMore_whenTouchEvent` ピン ロゴ が タッチされた とき。 ｜ NAME〈固定 ["LOGO","P0","P1","P2"]〉 ・ EVENT〈固定 ["DOWN","UP","CLICK"]〉

## アイコン45種

左上から行順の25桁。先頭の0を残す。月なら `scratch.microbitMore_displayMatrix({MATRIX:"0011001100011000110100110"});` を処理列に置く。

- ハート `0101011111111110111000100`
- 小さいハート `0000001010011100010000000`
- チェック `0000000001000101010001000`
- バツ `1000101010001000101010001`
- 笑顔 `0000001010000001000101110`
- にっこり `0000001010000000111000000`
- 悲しい `0000001010000000111010001`
- 怒り `1000101010000000111010001`
- 驚き `0101000000011100101001110`
- 眠い `0000011011000000011000000`
- ウインク `0000001011000001000101110`
- 泣き顔 `0101000000000010111010001`
- メガネ `0000011111110110000001110`
- おばけ `0111010101111111111110101`
- ロボット `0010011111101011111101010`
- 上 `0010001110101010010000100`
- 右 `0010000010111110001000100`
- 下 `0010000100101010111000100`
- 左 `0010001000111110100000100`
- 矢印両方向 `0000001010111110101000000`
- 丸 `0111010001100011000101110`
- 四角 `1111110001100011000111111`
- 三角 `0010001010010101000111111`
- ひし形 `0010001010100010101000100`
- 星 `0010011111011100101010001`
- 太陽 `1010101110110110111010101`
- 月 `0011001100011000110100110`
- 雨 `0111011111000000101010100`
- 傘 `0010001110111110010001100`
- 雪 `1010101010111110101010101`
- 音符 `0011100101001001110011100`
- 連符 `0111101001010011101111011`
- 家 `0010001110111111010110101`
- 木 `0010001110111110010000100`
- 花 `0010001110001001010101110`
- ネコ `1000111111101011111101110`
- ウサギ `0101001010111111010101110`
- 魚 `0001010101111111010100010`
- チョウ `1000111011011101101110001`
- アヒル `0110011101011110111000000`
- プラス `0000000100011100010000000`
- マイナス `0000000000011100000000000`
- 電波 `0000000001001011010110101`
- 全点灯 `1111111111111111111111111`
- 消灯 `0000000000000000000000000`
