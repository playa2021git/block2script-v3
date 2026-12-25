# V3 構成例集

各コード欄は別作品。実機の接続は03、安全確認は06を参照。試験用の端子・しきい値・URLを他の作品に流用しない。

## メーカー01　人感P0がONかつ明るさ10未満なら全点灯。P0不明の02では先に確認

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.operator_and({
      OPERAND1:scratch.operator_lt({OPERAND1:scratch.microbitMore_getLightLevel({}),OPERAND2:10}),
      OPERAND2:scratch.microbitMore_isPinHigh({PIN:"0"})
    }),SUBSTACK:()=>{
      scratch.microbitMore_displayMatrix({MATRIX:"1111111111111111111111111"});
    },SUBSTACK2:()=>{scratch.microbitMore_displayClear({});}});
    scratch.control_wait({DURATION:0.2});
  }});
});
```

## メーカー03　接続中200g以上で月を表示。Aで風袋引き

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.operator_and({
      OPERAND1:scratch.b2sscale_connected({}),
      OPERAND2:scratch.operator_not({OPERAND:scratch.operator_lt({OPERAND1:scratch.b2sscale_weight({}),OPERAND2:200})})
    }),SUBSTACK:()=>{
      scratch.microbitMore_displayMatrix({MATRIX:"0011001100011000110100110"});
    },SUBSTACK2:()=>{scratch.microbitMore_displayClear({});}});
    scratch.control_wait({DURATION:0.25});
  }});
});
scratch.script({x:20,y:420},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.control_if({CONDITION:scratch.b2sscale_connected({}),SUBSTACK:()=>{scratch.b2sscale_tare({});}});
});
```

## メーカー04　Aで月とチャイム

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.microbitMore_displayMatrix({MATRIX:"0011001100011000110100110"});
  scratch.b2smusic_setVolume({LEVEL:40});
  scratch.b2smusic_setTempo({BPM:120});
  scratch.b2smusic_playNote({NOTE:"C4",BEATS:"1/2",MODE:"wait"});
  scratch.b2smusic_rest({BEATS:"1/2"});
  scratch.b2smusic_playNote({NOTE:"G4",BEATS:"1",MODE:"wait"});
  scratch.microbitMore_displayClear({});
});
```

## メーカー05 A用　接続中の重量をAボタンで送信

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.b2sradio_setGroup({GROUP:2});
});
scratch.script({x:20,y:180},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.control_if({CONDITION:scratch.b2sscale_connected({}),SUBSTACK:()=>{
    scratch.b2sradio_sendNumber({VALUE:scratch.b2sscale_weight({})});
  }});
});
```

## メーカー05 B用　数値を受信して200g以上でハート

受信の塊は変数の更新だけですぐ終える。表示中の次の受信に備え、旗のループが最新の重さを読み、点灯状態が変わったときだけ表示する。ここでは未受信時も200g未満も消灯。受信が止まると最後の状態が残るので、通信断で消灯する仕様なら別途タイムアウトを設計する。

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.data_setvariableto({VARIABLE:"受信重量",VALUE:0});
  scratch.data_setvariableto({VARIABLE:"点灯中",VALUE:0});
  scratch.microbitMore_displayClear({});
  scratch.b2sradio_setGroup({GROUP:2});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.operator_lt({OPERAND1:scratch.data_variable({VARIABLE:"受信重量"}),OPERAND2:200}),
      SUBSTACK:()=>{
        scratch.control_if({CONDITION:scratch.operator_equals({OPERAND1:scratch.data_variable({VARIABLE:"点灯中"}),OPERAND2:1}),SUBSTACK:()=>{
          scratch.microbitMore_displayClear({});
          scratch.data_setvariableto({VARIABLE:"点灯中",VALUE:0});
        }});
      },SUBSTACK2:()=>{
        scratch.control_if({CONDITION:scratch.operator_equals({OPERAND1:scratch.data_variable({VARIABLE:"点灯中"}),OPERAND2:0}),SUBSTACK:()=>{
          scratch.microbitMore_displayMatrix({MATRIX:"0101011111111110111000100"});
          scratch.data_setvariableto({VARIABLE:"点灯中",VALUE:1});
        }});
      }});
    scratch.control_wait({DURATION:0.1});
  }});
});
scratch.script({x:580,y:20},()=>{
  scratch.b2sradio_whenNumber({});
  scratch.data_setvariableto({VARIABLE:"受信重量",VALUE:scratch.b2sradio_number({})});
});
```

## 配布例 outputs.sb3

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.microbitMore_displayMatrix({MATRIX:"0101011111111110111000100"});
  scratch.microbitMore_setAnalogOut({PIN:"0",LEVEL:50});
});
scratch.script({x:20,y:228},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.microbitMore_setAnalogOut({PIN:"0",LEVEL:0});
});
scratch.script({x:20,y:377},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"B",EVENT:"DOWN"});
  scratch.microbitMore_setAnalogOut({PIN:"0",LEVEL:100});
});
scratch.script({x:20,y:525},()=>{
  scratch.microbitMore_whenTouchEvent({NAME:"LOGO",EVENT:"DOWN"});
  scratch.microbitMore_playTone({FREQ:440,VOL:60});
  scratch.control_wait({DURATION:0.7});
  scratch.microbitMore_stopTone({});
});
scratch.script({x:20,y:778},()=>{
  scratch.microbitMore_whenGesture({GESTURE:"SHAKE"});
  scratch.microbitMore_displayText({TEXT:"HELLO",DELAY:100});
});
```

## 配布例 radio.sb3

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.b2sradio_setGroup({GROUP:1});
  scratch.b2sradio_setPower({POWER:6});
});
scratch.script({x:20,y:170},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.b2sradio_sendNumber({VALUE:42});
});
scratch.script({x:20,y:300},()=>{
  scratch.b2sradio_whenNumber({});
  scratch.looks_say({MESSAGE:scratch.b2sradio_number({})});
  scratch.microbitMore_displayMatrix({MATRIX:"0101011111111110111000100"});
});
```

## 配布例 scale.sb3

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.b2sscale_connected({}),SUBSTACK:()=>{
      scratch.looks_say({MESSAGE:scratch.operator_join({STRING1:scratch.b2sscale_weight({}),STRING2:" g"})});
    },SUBSTACK2:()=>{
      scratch.looks_say({MESSAGE:"重量センサをつないでください"});
    }});
    scratch.control_wait({DURATION:0.25});
  }});
});
scratch.script({x:20,y:310},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.b2sscale_tare({});
});
```

## 配布例 music.sb3

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.b2smusic_setVolume({LEVEL:50});
  scratch.b2smusic_setTempo({BPM:120});
  scratch.microbitMore_displayMatrix({MATRIX:"0101011111111110111000100"});
  scratch.b2smusic_playNote({NOTE:"C4",BEATS:"1/2",MODE:"wait"});
  scratch.b2smusic_playNote({NOTE:"E4",BEATS:"1/2",MODE:"wait"});
  scratch.b2smusic_playNote({NOTE:"G4",BEATS:"1",MODE:"wait"});
  scratch.b2smusic_rest({BEATS:"1/2"});
  scratch.microbitMore_displayMatrix({MATRIX:"0011100101001001110011100"});
  scratch.b2smusic_melody({SONG:"C4 D4 E4 G4 C5 G4 E4 -",BPM:120,MODE:"wait"});
  scratch.microbitMore_displayClear({});
});
```

## 配布例 io.sb3

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.microbitMore_setAnalogOut({PIN:"0",LEVEL:0});
});
scratch.script({x:20,y:160},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"B",EVENT:"DOWN"});
  scratch.microbitMore_setAnalogOut({PIN:"0",LEVEL:100});
});
scratch.script({x:20,y:300},()=>{
  scratch.microbitMore_whenTouchEvent({NAME:"LOGO",EVENT:"DOWN"});
  scratch.microbitMore_playTone({FREQ:440,VOL:25});
  scratch.control_wait({DURATION:0.5});
  scratch.microbitMore_stopTone({});
});
```

## P0のLEDをON/OFF

```javascript
scratch.script({x:40,y:40},()=>{
  scratch.event_whenflagclicked({});
  scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"true"});
  scratch.control_wait({DURATION:1});
  scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"false"});
});
```

## 明るさによる分岐

```javascript
scratch.script({x:40,y:40},()=>{
  scratch.event_whenflagclicked({});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.operator_lt({OPERAND1:scratch.microbitMore_getLightLevel({}),OPERAND2:30}),SUBSTACK:()=>{
      scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"true"});
    },SUBSTACK2:()=>{
      scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"false"});
    }});
    scratch.control_wait({DURATION:0.1});
  }});
});
```

## 加速度Xでスプライトを動かす

```javascript
scratch.script({x:40,y:40},()=>{
  scratch.event_whenflagclicked({});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.motion_changexby({DX:scratch.operator_divide({NUM1:scratch.microbitMore_getAcceleration({AXIS:"x"}),NUM2:1000})});
    scratch.control_wait({DURATION:0.1});
  }});
});
```

## TM画像認識の結果を比較する（TM2Scratch追加後。URLとClassは構文試験専用、実際の指定がないときは質問）

```javascript
scratch.script({x:40,y:40},()=>{
  scratch.event_whenflagclicked({});
  scratch.tm2scratch_setImageClassificationModelURL({URL:"https://teachablemachine.withgoogle.com/models/0rX_3hoH/"});
  scratch.tm2scratch_toggleClassification({CLASSIFICATION_STATE:"on"});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if({CONDITION:scratch.operator_equals({OPERAND1:scratch.tm2scratch_getImageLabel({}),OPERAND2:"Class 1"}),SUBSTACK:()=>{
      scratch.looks_say({MESSAGE:"Class 1を認識"});
    }});
    scratch.control_wait({DURATION:0.1});
  }});
});
```

## 明るさとボタンAを組み合わせる

```javascript
scratch.script({x:40,y:40},()=>{
  scratch.event_whenflagclicked({});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.operator_and({OPERAND1:scratch.operator_lt({OPERAND1:scratch.microbitMore_getLightLevel({}),OPERAND2:30}),OPERAND2:scratch.microbitMore_isButtonPressed({NAME:"A"})}),SUBSTACK:()=>{
      scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"true"});
    },SUBSTACK2:()=>{
      scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"false"});
    }});
    scratch.control_wait({DURATION:0.1});
  }});
});
```

## ヒステリシスと変数で出力の連続切替を抑える

```javascript
scratch.script({x:40,y:40},()=>{
  scratch.event_whenflagclicked({});
  scratch.data_setvariableto({VARIABLE:"点灯中",VALUE:0});
  scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"false"});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if({CONDITION:scratch.operator_and({OPERAND1:scratch.operator_equals({OPERAND1:scratch.data_variable({VARIABLE:"点灯中"}),OPERAND2:0}),OPERAND2:scratch.operator_lt({OPERAND1:scratch.microbitMore_getLightLevel({}),OPERAND2:30})}),SUBSTACK:()=>{
      scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"true"});
      scratch.data_setvariableto({VARIABLE:"点灯中",VALUE:1});
    }});
    scratch.control_if({CONDITION:scratch.operator_and({OPERAND1:scratch.operator_equals({OPERAND1:scratch.data_variable({VARIABLE:"点灯中"}),OPERAND2:1}),OPERAND2:scratch.operator_gt({OPERAND1:scratch.microbitMore_getLightLevel({}),OPERAND2:40})}),SUBSTACK:()=>{
      scratch.microbitMore_setDigitalOut({PIN:"0",LEVEL:"false"});
      scratch.data_setvariableto({VARIABLE:"点灯中",VALUE:0});
    }});
    scratch.control_wait({DURATION:0.1});
  }});
});
```

## 同じ作品で文字列と名前付き数値を送受信

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.b2sradio_setGroup({GROUP:3});
});
scratch.script({x:20,y:150},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"A",EVENT:"DOWN"});
  scratch.b2sradio_sendString({TEXT:"HELLO"});
});
scratch.script({x:20,y:300},()=>{
  scratch.microbitMore_whenButtonEvent({NAME:"B",EVENT:"DOWN"});
  scratch.b2sradio_sendValue({NAME:"score",VALUE:10});
});
scratch.script({x:370,y:20},()=>{
  scratch.b2sradio_whenString({});
  scratch.looks_say({MESSAGE:scratch.b2sradio_text({})});
});
scratch.script({x:370,y:170},()=>{
  scratch.b2sradio_whenValue({});
  scratch.control_if({CONDITION:scratch.operator_equals({OPERAND1:scratch.b2sradio_name({}),OPERAND2:"score"}),SUBSTACK:()=>{
    scratch.looks_say({MESSAGE:scratch.operator_join({STRING1:scratch.b2sradio_value({}),STRING2:scratch.operator_join({STRING1:" 受信強度 ",STRING2:scratch.b2sradio_strength({})})})});
  }});
});
```

## 基板音楽のテンポ変更、音量表示、半拍の演奏と持続音の停止

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.b2smusic_setTempo({BPM:100});
  scratch.b2smusic_changeTempo({DELTA:20});
  scratch.b2smusic_setVolume({LEVEL:35});
  scratch.looks_say({MESSAGE:scratch.operator_join({STRING1:scratch.b2smusic_tempo({}),STRING2:scratch.operator_join({STRING1:" BPM 音量 ",STRING2:scratch.b2smusic_volume({})})})});
  scratch.b2smusic_playHz({HZ:scratch.b2smusic_frequency({NOTE:"A4"}),BEATS:"1/2",MODE:"wait"});
  scratch.b2smusic_startTone({HZ:523});
  scratch.control_wait({DURATION:0.5});
  scratch.b2smusic_stop({});
});
```

## 超音波距離センサ HC-SR04

仮想基板はP0とP1。実機では5VのEchoを直結せず、電圧変換と共通GNDが必要。測定できない場合は0を表示せず、測定待ちとする。スペースで測定を停止。

```javascript
scratch.script({x:20,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.b2ssonar_start({TRIG:"P0",ECHO:"P1"});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.b2ssonar_valid({}),SUBSTACK:()=>{
      scratch.looks_say({MESSAGE:scratch.operator_join({STRING1:scratch.b2ssonar_distance({}),STRING2:" cm"})});
    },SUBSTACK2:()=>{
      scratch.looks_say({MESSAGE:"測定待ち"});
    }});
    scratch.control_wait({DURATION:0.2});
  }});
});
scratch.script({x:20,y:390},()=>{
  scratch.event_whenkeypressed({KEY_OPTION:"space"});
  scratch.b2ssonar_stop({});
});
scratch.script({x:490,y:20},()=>{
  scratch.event_whenflagclicked({});
  scratch.control_forever({SUBSTACK:()=>{
    scratch.control_if_else({CONDITION:scratch.b2ssonar_near({CM:20}),SUBSTACK:()=>{
      scratch.looks_setsizeto({SIZE:70});
    },SUBSTACK2:()=>{
      scratch.control_if_else({CONDITION:scratch.b2ssonar_far({CM:20}),SUBSTACK:()=>{
        scratch.looks_setsizeto({SIZE:30});
      },SUBSTACK2:()=>{
        scratch.looks_setsizeto({SIZE:40});
      }});
    }});
    scratch.control_wait({DURATION:0.2});
  }});
});
```
