(function (root, factory) {
  const data = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = data;
  } else {
    root.TREASURE_HUNT_DATA = data;
  }
})(globalThis, function () {
  const CLUES = {
    sleigh: {
      title: "Flying Sleigh",
      body: `The North Pole has bent the rules,\nDefying gravity, baffling fools.\nA Christmas wonder, suspended in air,\nFind the festive mystery waiting there.`,
      location: "Flying Sleigh",
      floor: 6,
      devCode: "Reindeer",
      codeHash: ""
    },
    kombucha: {
      title: "Kombucha Machine",
      body: `I have no cork, yet bubbles rise,\nA little fizz in a healthier disguise.\nWhere sugar meets a cultured brew,\nYour next Christmas secret waits for you.`,
      location: "Kombucha machine",
      floor: 6,
      devCode: "Snowman",
      codeHash: ""
    },
    coffee: {
      title: "Coffee Machine",
      body: `Somewhere, a royal one stands apart,\nWith a little more flair and a fancier heart.\nIts sisters may brew, but not quite the same,\nFind the one that deserves the crown and fame.`,
      location: "Coffee Machine",
      floor: 6,
      devCode: "Gingerbread",
      codeHash: ""
    },
    inflatableTree: {
      title: "Inflatable Tree",
      body: `Not carved in wood, nor built to last,\nA little breath gives shape so fast.\nWhere seven squares find their root,\nA festive figure awaits pursuit.`,
      location: "Inflatable tree - 7th floor",
      floor: 7,
      devCode: "Present",
      codeHash: ""
    },
    tableTennis: {
      title: "TT Table",
      body: `Two sides await beneath winter cheer,\nA little white traveller flies far and near.\nNo sleigh, no reindeer, just skill and play,\nFind where the elves might rally away.`,
      location: "TT Table",
      floor: 6,
      devCode: "Candy cane",
      codeHash: ""
    },
    foosball: {
      title: "Foosball",
      body: `No players tire, no whistles blow,\nYet every match brings highs and lows.\nA twist of fate, a spinning crew,\nWhere goals are scored by hands, not shoes.`,
      location: "Foosball",
      floor: 7,
      devCode: "Stocking",
      codeHash: ""
    },
    b1: {
      title: "B1",
      body: `Where hunger meets its long-awaited fate,\nAnd little surprises congregate.\nNeither a kitchen nor a dining hall,\nFind the place that welcomes them all.`,
      location: "B1",
      floor: -1,
      devCode: "Bell",
      codeHash: ""
    },
    vehicleEntrance: {
      title: "Vehicle Entry Security Booth",
      body: `A silent eye decides who may pass,\nNo keys are needed, no foot on the gas.\nBeside the watchman who guards the way,\nFind where four wheels are granted their say.`,
      location: "Vehicle entry security booth",
      floor: 0,
      devCode: "Ornament",
      codeHash: ""
    },
    printer: {
      title: "Printer/Shredder",
      body: `Where the bills are raised and systems run,\nAnd admin keeps things ticking along.\nWhen words and numbers need a twin,\nFind the machine that puts them on paper thin.`,
      location: "Printer/Shredder",
      floor: 6,
      devCode: "Holly",
      codeHash: ""
    },
    extinguisher: {
      title: "Fire Extinguisher",
      body: `I wait where footsteps rise and fall,\nA silent guard against danger's call.\nThough flames may dance, I bring their end,\nLook where one floor meets the next, my friend.`,
      location: "Fire extinguisher",
      floor: 7,
      devCode: "Sleigh",
      codeHash: ""
    },
    reindeer: {
      title: "Reindeer Without Jesus",
      body: `Where “Deck the Halls” first found its cheer,\nThe earliest champions make their home here.\nA lone traveller with antlers stands,\nGuarding the welcome to these festive lands.`,
      location: "Reindeer without jesus",
      floor: 7,
      devCode: "Tinsel",
      codeHash: ""
    },
    vending: {
      title: "Vending Machine",
      body: `Where every little meeting space has a number to its name,\nA different kind of gathering plays a different game.\nWhen hunger strikes and snacks are due,\nA little machine has a treat for you.`,
      location: "Vending machine",
      floor: 6,
      devCode: "Chimney",
      codeHash: ""
    },
    balcony: {
      title: "7th Balcony",
      body: `Where deadlines chase and screens grow dim,\nSome seek a pause on a whim.\nWhere property deals take their stride,\nA breath of fresh air waits just outside. 🎄`,
      location: "7th balcony",
      floor: 7,
      devCode: "Mitten",
      codeHash: ""
    },
    janitorRoom: {
      title: "Janitor Room",
      body: `Where things are cleaned but rarely seen,\nA little room keeps the workplace pristine.\nSeek the floor where TMT holds its ground,\nAnd find the hidden clue where brooms abound.`,
      location: "Janitor room",
      floor: 6,
      devCode: "Nutcracker",
      codeHash: ""
    },
    santaPoster: {
      title: "Santa's Workshop Poster",
      body: `Santa's busy getting ready for the night,\nHis plans are displayed for all in sight.\nFind the place where his workshop is shown,\nAnd your next little secret is waiting to be known.`,
      location: "Huge Poster - Santa's workshop",
      floor: 7,
      devCode: "Angel",
      codeHash: ""
    },
    final: {
      title: "The Final Challenge",
      body: "",
      location: "Gratitude wall",
      floor: 6,
      devCode: "Elf",
      codeHash: ""
    }
  };

  const SHARED_FINAL_CLUE = "final";
  const TEAM_NAMES = [
    "Santa Will Get Back to You", "The Royndeers", "Project(ed) Winners", "Team Sampath", "Elf-Employed",
    "Provident Friends", "Jolly Good Fellows", "PLAD Royale", "Land Mafia", "Merry JyoMas",
    "Gratuity Grinches", "Deemed To Be", "Data Protection Claus", "The Wolves of Snow Street", "Frost & Furious",
    "Jingle Bell Rockers", "Sleigh what?!", "Shishimaru", "Merry Crisis Management"
  ];

  function mulberry32(seed) {
    return function () {
      let value = (seed += 0x6d2b79f5);
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(values, rand) {
    const result = [...values];
    for (let index = result.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(rand() * (index + 1));
      [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }
    return result;
  }

  function buildRoute(teamIndex, usedSets) {
    const floorSixIds = Object.keys(CLUES).filter(id => id !== SHARED_FINAL_CLUE && CLUES[id].floor === 6);
    const floorSevenIds = Object.keys(CLUES).filter(id => CLUES[id].floor === 7);
    const regularIds = [...floorSixIds, ...floorSevenIds];
    const restrictedIds = ["b1", "vehicleEntrance"];

    for (let attempt = 0; attempt < 1000; attempt++) {
      const rand = mulberry32((teamIndex + 1) * 9973 + attempt * 7919);
      const lastClue = shuffled(floorSixIds, rand)[0];
      const restrictedClue = shuffled(restrictedIds, rand)[0];
      const selectedRegular = shuffled(regularIds.filter(id => id !== lastClue), rand).slice(0, 4);

      if (!selectedRegular.some(id => CLUES[id].floor === 7)) continue;

      const clueIds = [restrictedClue, ...selectedRegular, lastClue];
      const setKey = [...clueIds].sort().join("|");
      if (usedSets.has(setKey)) continue;

      usedSets.add(setKey);
      return [...shuffled(clueIds.slice(0, 5), rand), lastClue, SHARED_FINAL_CLUE];
    }

    throw new Error("Unable to create another unique route that satisfies the floor constraints.");
  }

  function createTeams() {
    const usedSets = new Set();
    return Object.fromEntries(TEAM_NAMES.map((name, index) => {
      const number = String(index + 1).padStart(2, "0");
      const team = {
        id: `team-${number}`,
        name,
        pin: String(1000 + (index + 1) * 37),
        route: buildRoute(index, usedSets)
      };
      return [team.id, team];
    }));
  }

  return { CLUES, SHARED_FINAL_CLUE, TEAM_NAMES, createTeams };
});
