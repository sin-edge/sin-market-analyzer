'use strict';

importScripts('market.js');

self.onmessage = ({data}) => {
  try {
    self.postMessage({source:Market.inspect(Market.decode(data))});
  } catch (error) {
    self.postMessage({error:error.message});
  }
};
