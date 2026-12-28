@behavior @isolated
Feature: Security credentials

  Scenario Outline: the Pi credential changes through <case>
    When the Pi credential changes through "<case>"
    Then the old credential fails without a native read

    Examples:
      | case       |
      | generation |
      | revocation |
      | stop       |
