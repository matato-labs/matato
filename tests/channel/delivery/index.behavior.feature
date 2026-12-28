@behavior @channel
Feature: Telegram delivery

  Scenario: Recovery rejects a persisted unsupported operation before transport and still sends text
    When delivery recovery encounters a stored unsupported operation
    Then recovery rejects a persisted unsupported operation before transport and still sends text

  Scenario Outline: Telegram receives a reply after <case>
    When Telegram receives a reply after "<case>"
    Then Telegram does not replay the reply after restart

    Examples:
      | case                 |
      | server failure       |
      | credential rejection |
      | invalid receipt      |

  Scenario: Telegram retries a rate-limited reply without rerunning the Pi turn
    When Telegram rate limits a reply
    Then Telegram retries a rate-limited reply without rerunning the Pi turn
