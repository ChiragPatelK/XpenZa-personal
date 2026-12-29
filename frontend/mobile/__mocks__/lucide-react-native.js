const React = require('react');
const { View } = require('react-native');

function createIcon(name) {
  const Icon = (props) => React.createElement(View, { testID: `icon-${name}`, ...props });
  Icon.displayName = name;
  return Icon;
}

module.exports = new Proxy(
  {
    __esModule: true,
    X: createIcon('X'),
    Home: createIcon('Home'),
    ListOrdered: createIcon('ListOrdered'),
    PiggyBank: createIcon('PiggyBank'),
    Plus: createIcon('Plus'),
    Users: createIcon('Users'),
    Banknote: createIcon('Banknote'),
    Camera: createIcon('Camera'),
    FileSpreadsheet: createIcon('FileSpreadsheet'),
    Image: createIcon('Image'),
    MessageSquareText: createIcon('MessageSquareText'),
    Moon: createIcon('Moon'),
    Sun: createIcon('Sun'),
    Sparkles: createIcon('Sparkles'),
    Wallet: createIcon('Wallet'),
  },
  {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'symbol' || prop === 'then' || prop === 'default') return undefined;
      return createIcon(String(prop));
    },
  }
);
