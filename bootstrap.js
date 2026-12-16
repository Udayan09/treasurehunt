const api = require("./api");

exports.handler = async event => {
  event.path = "/api/admin/bootstrap";
  event.httpMethod = "POST";
  return api.handler(event);
};
