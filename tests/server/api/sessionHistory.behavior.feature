@behavior @backend
Feature: Session history

  Scenario: HTTP and WebSocket history pages preserve absolute cursors and recover current state across restart
    When I page through history before and after restart
    Then HTTP and WebSocket history pages preserve absolute cursors and recover current state across restart
