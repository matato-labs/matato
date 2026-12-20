@channelStorage
Feature: Channel availability after an upgrade
  Scenario: Only Telegram connections and routes are active
    Given a database with enabled Telegram and Discord connections
    When the channel repository loads the saved connections
    Then only the Telegram connection and its binding are available
    And the database retains the retired connection and binding
