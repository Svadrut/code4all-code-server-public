# Lesson 9

## Vocabulary

| Word | Meaning |
| --- | --- |
| list | An ordered collection of values |
| index | The position of an item, counting from 0 |
| append | Add an item to the end of a list |
| dictionary | A collection that pairs keys with values |
| key | The name used to look up a value in a dictionary |

## Examples

### 1. Create and update a list

```python
friends = ["Bob", "Joe", "Tom"]
print(friends[0])
print(friends[2])
print(len(friends))

friends.append("Ana")
print(friends)
```

### 2. Loop through a list

```python
for person in friends:
    print("Hello,", person)
```

### 3. Create and update a dictionary

```python
scores = {"Bob": 5, "Joe": 33}
print(scores["Joe"])

scores["Ana"] = 12
print(scores)
```

A list answers a question such as "what is third?" A dictionary answers a question such as "what is Joe's score?"

## Individual practice

Build a small roster or inventory program. Store names in a list and details about each one in a dictionary. Print everything with a loop, add one new entry, and print again.

Challenge: find and print the largest number in a list of scores without using `max()`.
