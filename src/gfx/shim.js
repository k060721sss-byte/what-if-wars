// 일꾼(Worker)에는 화면이 없어 캔버스만 대신 만들어 줌. 다른 것보다 먼저 불러야 함
self.document = { createElement: () => new OffscreenCanvas(1, 1), documentElement: {}, addEventListener() {}, hidden: false };
